import { loadConnection } from "./adapters/credentials";
import { iinaTransport } from "./adapters/iina-transport";
import { errorCode, StashError } from "./core/errors";
import { PlaybackController, type PlayerPort } from "./core/playback";
import type { PlayRequest } from "./core/protocol";
import { StashClient } from "./core/stash";

const { core, mpv, file, utils, preferences, global: host, console: log } = iina;
const QUEUE_FILE = "@tmp/queue.m3u8";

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
};

const controller = new PlaybackController({
  player,
  baseUrl: () => loadConnection()?.url ?? "",
  resolve(id) {
    const connection = loadConnection();
    if (!connection) return Promise.reject(new StashError("unauthorized"));
    return new StashClient(connection, iinaTransport).playback(id);
  },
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

// Replies are deferred: answering a global message in the same call can crash IINA.
host.onMessage("play", (request: PlayRequest) => {
  setTimeout(() => controller.play(request.items, request.startIndex), 0);
});
host.onMessage("ping", () => {
  setTimeout(() => host.postMessage("pong", {}), 0);
});
if (host.getLabel() === "stash") {
  setTimeout(() => host.postMessage("player-ready", {}), 0);
}
