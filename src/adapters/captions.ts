import { errorCode } from "../core/errors";
import type { Caption } from "../core/stash";
import { loadConnection } from "./credentials";

/** Downloads a scene's captions with the key in a header, so it stays out of the player. */
export async function addCaptions(captions: Caption[], log: (line: string) => void): Promise<void> {
  const apiKey = loadConnection()?.apiKey;
  if (!apiKey) return;
  for (const [index, caption] of captions.entries()) {
    const target = `@tmp/caption-${index}.vtt`;
    try {
      await iina.http.download(caption.url, target, {
        method: "GET",
        headers: { ApiKey: apiKey },
        params: {},
        data: {},
      });
      // Download callbacks arrive on a background thread.
      setTimeout(() => iina.core.subtitle.loadTrack(iina.utils.resolvePath(target)), 0);
    } catch (error) {
      log(`caption failed index=${index} code=${errorCode(error)}`);
    }
  }
}
