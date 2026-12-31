import { useEffect, useMemo, useState } from "preact/hooks";
import type { ConnectResult, PlayItem, UiConfig } from "../core/protocol";
import type { Source } from "../core/source";
import { StashClient } from "../core/stash";
import { toPlayItem } from "./actions";
import { listen, post } from "./bridge";
import { Connect } from "./connect";
import { Entities, SavedFilters } from "./entities";
import { Queue } from "./queue";
import { Scenes } from "./scenes";
import { fetchTransport } from "./transport";

const TABS = [
  ["scenes", "Scenes"],
  ["continue", "Continue watching"],
  ["filters", "Saved filters"],
  ["performers", "Performers"],
  ["studios", "Studios"],
  ["tags", "Tags"],
  ["groups", "Groups"],
] as const;
type Tab = (typeof TABS)[number][0];

const ALL: Source = { label: "scenes" };
const CONTINUE: Source = {
  label: "started scenes",
  sceneFilter: { resume_time: { modifier: "GREATER_THAN", value: 0 } },
  sort: "last_played_at",
  direction: "DESC",
};

export function App() {
  const [config, setConfig] = useState<UiConfig | null>(null);
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>("scenes");
  const [opened, setOpened] = useState<Source | null>(null);
  const [queue, setQueue] = useState<PlayItem[]>([]);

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

  const show = (next: Tab) => {
    setTab(next);
    setOpened(null);
  };
  const source = opened ?? (tab === "scenes" ? ALL : tab === "continue" ? CONTINUE : null);

  return (
    <>
      <nav>
        <div class="tabs">
          {TABS.map(([id, label]) => (
            <button type="button" key={id} aria-current={tab === id} onClick={() => show(id)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setEditing(true)}>
          Server
        </button>
      </nav>
      {opened && (
        <p class="crumb">
          <button type="button" onClick={() => setOpened(null)}>
            ‹ Back
          </button>{" "}
          {opened.label}
        </p>
      )}
      {source ? (
        <Scenes
          key={JSON.stringify(source)}
          client={client}
          connection={connection}
          source={source}
          limit={config.queueLimit}
          onQueue={(scene) => setQueue((current) => [...current, toPlayItem(scene)])}
        />
      ) : tab === "filters" ? (
        <SavedFilters client={client} onOpen={setOpened} />
      ) : (
        tab !== "scenes" &&
        tab !== "continue" && (
          <Entities
            key={tab}
            client={client}
            connection={connection}
            kind={tab}
            onOpen={setOpened}
          />
        )
      )}
      <Queue items={queue} onChange={setQueue} />
    </>
  );
}
