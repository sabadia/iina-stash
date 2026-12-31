import { useState } from "preact/hooks";
import type { ConnectRequest, UiConfig } from "../core/protocol";
import { post } from "./bridge";

interface Props {
  config: UiConfig;
  status: string;
  /** Set when there is a working connection to go back to. */
  onCancel?: (() => void) | undefined;
}

export function Connect({ config, status, onCancel }: Props) {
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
        />
      </label>
      <p class="hint">
        In Stash: Settings, Security, API Key. Leave empty if your server has no login.
      </p>
      <button type="submit" class="primary">
        Connect
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      )}
      <p role="status">{status}</p>
    </form>
  );
}
