import { useState } from "preact/hooks";
import type { ConnectRequest, UiConfig } from "../core/protocol";
import { post } from "./bridge";

export function Connect({ config, status }: { config: UiConfig; status: string }) {
  const [url, setUrl] = useState(config.url);
  const [apiKey, setApiKey] = useState("");

  const submit = (event: Event) => {
    event.preventDefault();
    const request: ConnectRequest = { url, apiKey };
    post("connect", request);
  };

  return (
    <form class="connect" onSubmit={submit}>
      <h1>Connect to Stash</h1>
      <label>
        Server address
        <input value={url} onInput={(e) => setUrl(e.currentTarget.value)} required />
      </label>
      <label>
        API key
        <input
          type="password"
          value={apiKey}
          placeholder={config.connected ? "Leave empty to keep the saved key" : ""}
          onInput={(e) => setApiKey(e.currentTarget.value)}
          required={!config.connected}
        />
      </label>
      <p class="hint">In Stash: Settings, Security, API Key.</p>
      <button type="submit">Connect</button>
      <p role="status">{status}</p>
    </form>
  );
}
