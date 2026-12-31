import { useEffect, useMemo, useState } from "preact/hooks";
import type { ConnectResult, UiConfig } from "../core/protocol";
import { StashClient } from "../core/stash";
import { listen, post } from "./bridge";
import { Connect } from "./connect";
import { Scenes } from "./scenes";
import { fetchTransport } from "./transport";

export function App() {
  const [config, setConfig] = useState<UiConfig | null>(null);
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    listen<UiConfig>("config", setConfig);
    listen<ConnectResult>("connect-result", (result) => {
      setStatus(result.message);
      if (result.ok) setEditing(false);
    });
    post("ready");
  }, []);

  const connection = useMemo(
    () => (config?.connected ? { url: config.url, apiKey: config.apiKey } : null),
    [config],
  );
  const client = useMemo(
    () => connection && new StashClient(connection, fetchTransport),
    [connection],
  );

  if (!config) return <p>Loading…</p>;
  if (!connection || !client || editing) return <Connect config={config} status={status} />;
  return (
    <>
      <nav>
        <strong>Stash</strong>
        <button type="button" onClick={() => setEditing(true)}>
          Server
        </button>
      </nav>
      <Scenes client={client} connection={connection} />
    </>
  );
}
