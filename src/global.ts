import { loadConnection, saveConnection } from "./adapters/credentials";
import { iinaTransport } from "./adapters/iina-transport";
import { encodePayload } from "./core/bridge";
import { describeError, errorCode } from "./core/errors";
import { PlayerLink } from "./core/player-link";
import type { ConnectRequest, ConnectResult, PlayRequest, UiConfig } from "./core/protocol";
import { StashClient } from "./core/stash";
import { normalizeBaseUrl } from "./core/urls";

const { global: host, menu, standaloneWindow: browser, console: log } = iina;

let browserLoaded = false;

const link = new PlayerLink(
  {
    create: () => host.createPlayerInstance({ label: "stash", enablePlugins: true }),
    post: (player, name, data) => host.postMessage(player, name, data),
  },
  { set: setTimeout, clear: (handle) => clearTimeout(handle as string) },
);
host.onMessage("pong", () => link.heard());
host.onMessage("player-ready", () => link.heard());

const send = (name: string, data: unknown) => browser.postMessage(name, encodePayload(data));

function queueLimit(): number {
  const value = Math.floor(Number(iina.preferences.get("queue_limit")));
  return value >= 1 ? Math.min(value, 5000) : 1000;
}

function sendConfig(): void {
  const connection = loadConnection();
  const config: UiConfig = {
    url: connection?.url ?? "",
    apiKey: connection?.apiKey ?? "",
    connected: connection !== null,
    queueLimit: queueLimit(),
  };
  send("config", config);
}

async function connect(request: ConnectRequest): Promise<ConnectResult> {
  try {
    const url = normalizeBaseUrl(request.url);
    const stored = loadConnection();
    const apiKey = request.apiKey.trim() || (stored?.url === url ? stored.apiKey : "");
    const started = Date.now();
    const version = await new StashClient({ url, apiKey }, iinaTransport).version();
    const answered = Date.now();
    const saved = saveConnection({ url, apiKey });
    log.log(`connect server_ms=${answered - started} keychain_ms=${Date.now() - answered}`);
    if (!saved) {
      return { ok: false, message: "Could not save the key in the Keychain" };
    }
    return { ok: true, message: `Connected to Stash ${version}` };
  } catch (error) {
    log.log(`connect failed code=${errorCode(error)}`);
    return { ok: false, message: describeError(error) };
  }
}

export function openBrowser(): void {
  if (!browserLoaded) {
    browser.loadFile("dist/ui/window.html");
    // Loading a page drops its listeners, so they are added afterwards.
    browser.onMessage("ready", () => setTimeout(sendConfig, 0));
    browser.onMessage("connect", (request: ConnectRequest) => {
      void connect(request).then((result) => {
        send("connect-result", result);
        if (result.ok) sendConfig();
      });
    });
    browser.onMessage("play", (request: PlayRequest) => {
      void link.send("play", request).then((sent) => {
        if (!sent) log.error("no player answered");
      });
    });
    browser.setProperty({ title: "Stash", resizable: true });
    browser.setFrame(1100, 760);
    browserLoaded = true;
  }
  browser.open();
}

menu.addItem(menu.item("Stash Browser…", openBrowser, { keyBinding: "Meta+B" }));
