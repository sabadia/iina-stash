import type { Connection } from "../core/stash";

// The address is not secret; the key lives in the macOS Keychain.
const SERVICE = "stash";
const ACCOUNT = "apikey";

export function loadConnection(): Connection | null {
  const url = iina.preferences.get("url");
  const apiKey = iina.utils.keychainRead(SERVICE, ACCOUNT);
  // A server without authentication has no key.
  return typeof url === "string" && url ? { url, apiKey: apiKey || "" } : null;
}

export function saveConnection({ url, apiKey }: Connection): boolean {
  if (!iina.utils.keychainWrite(SERVICE, ACCOUNT, apiKey)) return false;
  iina.preferences.set("url", url);
  iina.preferences.sync();
  return true;
}
