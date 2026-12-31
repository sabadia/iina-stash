import { addCaptions } from "./adapters/captions";
import { openInStash, uiConfig } from "./adapters/config";
import { loadConnection } from "./adapters/credentials";
import { iinaTransport } from "./adapters/iina-transport";
import { renderStashMenu } from "./adapters/stash-menu";
import { encodePayload } from "./core/bridge";
import { errorCode, StashError } from "./core/errors";
import { PlaybackController, type PlayerPort } from "./core/playback";
import type { EditRequest, PlayRequest } from "./core/protocol";
import { SceneSession, type SceneState } from "./core/scene-session";
import { StashClient } from "./core/stash";

const { core, mpv, file, utils, preferences, menu, event, sidebar, console: log } = iina;
const { global: host } = iina;
// @tmp is shared by every player, so each writes its own queue.
const QUEUE_FILE = `@tmp/queue-${Date.now()}-${Math.floor(Math.random() * 1e6)}.m3u8`;

const player: PlayerPort = {
  isIdle: () => core.status.idle,
  writeQueue(content) {
    file.write(QUEUE_FILE, content);
    return utils.resolvePath(QUEUE_FILE);
  },
  open: (path) => core.open(path),
  getString: (name) => mpv.getString(name) ?? "",
  getNumber: (name) => mpv.getNumber(name),
  set: (name, value) => mpv.set(name, value),
  command: (name, args) => mpv.command(name, args),
  notify: (message) => core.osd(message),
  reveal() {
    core.window.miniaturized = false;
    mpv.set("pause", false);
  },
};

function client(): StashClient | null {
  const connection = loadConnection();
  return connection ? new StashClient(connection, iinaTransport) : null;
}

export const session = new SceneSession({
  client,
  syncEnabled: () => preferences.get("sync_activity") !== false,
  notify: (message) => core.osd(message),
  log: (line) => log.log(line),
  changed(scene) {
    updateMenu(scene);
    sendToSidebar("now", scene);
  },
  setChapters: (list) => mpv.set("chapter-list", list as unknown as string),
  addCaptions(captions) {
    const id = session.scene?.id;
    if (!id) return;
    const name = `${host.getLabel() ?? "player"}-${id}`;
    const stillWanted = () => session.scene?.id === id;
    void addCaptions(captions, name, stillWanted, (line) => log.log(line));
  },
});

const controller = new PlaybackController({
  player,
  baseUrl: () => loadConnection()?.url ?? "",
  resolve: (id) => client()?.playback(id) ?? Promise.reject(new StashError("unauthorized")),
  prepared: (ref, playback) => session.prepare(ref, playback),
  loading: () => session.discard(),
  failed: () => session.release(),
  now: () => Date.now() / 1000,
  resumeEnabled: () => preferences.get("resume") !== false,
  log: (line) => log.log(line),
});

// mpv waits for an async hook until `next` is called, so it must be called on every path.
mpv.addHook("on_load", 50, async (next) => {
  try {
    await controller.onLoad();
  } catch (error) {
    log.error(`load hook failed code=${errorCode(error)}`);
  } finally {
    next?.();
  }
});

// The position is still readable in on_unload, so the last one gets saved.
mpv.addHook("on_unload", 50, () => {
  session.tick(mpv.getNumber("time-pos"), core.status.paused);
  session.unload();
});
event.on("iina.file-loaded", () => {
  session.loaded();
  sendConfig();
  if (controller.takeRepause()) setTimeout(() => core.pause(), 200);
});
event.on("iina.window-will-close", () => session.unload());
setInterval(() => {
  if (!session.scene || core.status.idle) return;
  const position = mpv.getNumber("time-pos");
  session.tick(position, core.status.paused);
  if (controller.expiring()) {
    session.hold();
    controller.reopen(position, core.status.paused);
  }
}, 1000);

// Scene changes can arrive while the menu is being read, so it is rebuilt on the next turn.
function updateMenu(scene: SceneState | null): void {
  setTimeout(() => renderStashMenu(menu, session, scene), 0);
}
updateMenu(null);

function sendToSidebar(name: string, data: unknown): void {
  if (sidebarLoaded) sidebar.postMessage(name, encodePayload(data));
}

// The server or key may have changed in the browser window since the sidebar was told.
let sentConfig = "";
function sendConfig(): void {
  if (!sidebarLoaded) return;
  const config = uiConfig();
  const next = JSON.stringify(config);
  if (next === sentConfig) return;
  sentConfig = next;
  sendToSidebar("config", config);
}

function edit({ action, value }: EditRequest): void {
  if (action === "seek") core.seekTo(value);
  else if (action === "rate") void session.setRating(value);
  else if (action === "o") void session.changeOCounter(value < 0 ? -1 : 1);
  else void session.toggleOrganized();
}

let sidebarLoaded = false;
event.on("iina.window-loaded", () => {
  sidebar.loadFile("dist/ui/sidebar.html");
  // Loading a page drops its listeners, so they are added afterwards.
  sidebar.onMessage("ready", () => {
    setTimeout(() => {
      sidebarLoaded = true;
      sentConfig = "";
      sendConfig();
      sendToSidebar("now", session.scene);
    }, 0);
  });
  sidebar.onMessage("play", (request: PlayRequest) => {
    setTimeout(() => controller.play(request.items, request.startIndex), 0);
  });
  sidebar.onMessage("edit", (request: EditRequest) => setTimeout(() => edit(request), 0));
  sidebar.onMessage("open", (id: string) => openInStash(id));
});

// Replies are deferred: answering a global message in the same call can crash IINA.
host.onMessage("play", (request: PlayRequest) => {
  setTimeout(() => controller.play(request.items, request.startIndex), 0);
});
host.onMessage("ping", () => {
  setTimeout(() => host.postMessage("pong", {}), 0);
});
// Posted at load, not on window-loaded: a new player has no window until it opens something.
if (host.getLabel() === "stash") {
  setTimeout(() => host.postMessage("player-ready", {}), 0);
}
