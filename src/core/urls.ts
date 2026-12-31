import { StashError } from "./errors";

// JavaScriptCore has no URL class, so addresses are parsed here.
const ADDRESS = /^(https?):\/\/([^/?#\s@]+)(\/[^?#\s]*)?(?=$|[?#])/i;

/** Returns `scheme://host[:port][/prefix]` without a trailing slash. */
export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const match = ADDRESS.exec(withScheme);
  if (!match) throw new StashError("bad_url");
  const scheme = match[1]!.toLowerCase();
  const host = match[2]!.toLowerCase().replace(scheme === "https" ? /:443$/ : /:80$/, "");
  const prefix = (match[3] ?? "").replace(/\/+$/, "").replace(/\/graphql$/i, "");
  return `${scheme}://${host}${prefix}`;
}

/**
 * Moves a URL the server returned onto the configured address. A reverse proxy can make Stash
 * build links with another scheme or host, and nothing of ours may be sent anywhere else.
 */
export function rebase(baseUrl: string, serverUrl: string): string {
  const match = ADDRESS.exec(serverUrl);
  if (!match) throw new StashError("bad_url");
  const origin = ADDRESS.exec(baseUrl);
  if (!origin) throw new StashError("bad_url");
  const rest = serverUrl.slice(`${match[1]}://${match[2]}`.length);
  return `${origin[1]}://${origin[2]}${rest}`;
}

export interface StreamRef {
  id: string;
  /** Seconds. Set for marker clips. */
  start?: number;
  end?: number;
}

/** The address kept in playlists and history: no key, no signature. */
export function streamUrl(baseUrl: string, ref: StreamRef): string {
  const url = `${baseUrl}/scene/${ref.id}/stream`;
  if (ref.start === undefined) return url;
  return ref.end === undefined ? `${url}#t=${ref.start}` : `${url}#t=${ref.start},${ref.end}`;
}

export function parseStreamUrl(baseUrl: string, url: string): StreamRef | null {
  const prefix = `${baseUrl}/scene/`;
  if (!baseUrl || !url.startsWith(prefix)) return null;
  const match = /^(\d+)\/stream(?:#t=(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?)?$/.exec(
    url.slice(prefix.length),
  );
  if (!match) return null;
  const ref: StreamRef = { id: match[1]! };
  if (match[2] !== undefined) ref.start = Number(match[2]);
  if (match[3] !== undefined) ref.end = Number(match[3]);
  return ref;
}

/** When a signed address stops working, in Unix seconds. */
export function expiryOf(url: string): number | undefined {
  const match = /[?&]expires=(\d+)/.exec(url);
  return match ? Number(match[1]) : undefined;
}
