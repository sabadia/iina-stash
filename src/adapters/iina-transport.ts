import type { Transport } from "../core/stash";

const TIMEOUT_MS = 20_000;

export const iinaTransport: Transport = (url, apiKey, body) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
    const done = (response: { statusCode?: number; data?: unknown }) => {
      // HTTP callbacks arrive on a background thread. A timer moves what follows to the main
      // thread, where menus and windows may be touched.
      setTimeout(() => {
        clearTimeout(timer);
        // IINA rejects with the response for HTTP errors, and without a status for network ones.
        if (response?.statusCode) resolve({ status: response.statusCode, body: response.data });
        else reject(new Error("network"));
      }, 0);
    };
    iina.http
      .post(url, {
        // Lower case: IINA's HTTP library only sends JSON when the header is spelled this way.
        headers: { "content-type": "application/json", ApiKey: apiKey },
        params: {},
        data: body,
      })
      .then(done, done);
  });
