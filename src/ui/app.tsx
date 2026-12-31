import { useEffect, useMemo, useState } from "preact/hooks";
import type { ConnectResult, PlayItem, UiConfig } from "../core/protocol";
import type { SceneState } from "../core/scene-session";
import type { Source } from "../core/source";
import { StashClient } from "../core/stash";
import { toPlayItem } from "./actions";
import { listen, post } from "./bridge";
import { Connect } from "./connect";
import { Entities, SavedFilters } from "./entities";
import { Markers } from "./markers";
import { Queue } from "./queue";
import { SceneDetails } from "./scene-detail";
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
  ["markers", "Markers"],
] as const;
type Tab = (typeof TABS)[number][0] | "now";

const ALL: Source = { label: "scenes" };
const CONTINUE: Source = {
  label: "started scenes",
  sceneFilter: { resume_time: { modifier: "GREATER_THAN", value: 0 } },
  sort: "last_played_at",
  direction: "DESC",
};

/** The sidebar is the same app, narrow, with the playing scene first and no connection form. */
export function App({ sidebar = false }: { sidebar?: boolean }) {
  const [config, setConfig] = useState<UiConfig | null>(null);
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>(sidebar ? "now" : "scenes");
  const [playing, setPlaying] = useState<SceneState | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [opened, setOpened] = useState<Source | null>(null);
  const [queue, setQueue] = useState<PlayItem[]>([]);

  useEffect(() => {
    listen<UiConfig>("config", setConfig);
    listen<ConnectResult>("connect-result", (result) => {
      setStatus(result.message);
      if (result.ok) setEditing(false);
    });
    listen<SceneState | null>("now", (scene) => setPlaying(scene && { ...scene }));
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
  if (sidebar && (!connection || !client)) {
    return (
      <p class="empty">
        Connect in the Stash Browser (Plugin menu), then{" "}
        <button type="button" onClick={() => post("ready")}>
          retry
        </button>
      </p>
    );
  }
  if (!connection || !client || editing) {
    const cancel = connection ? () => setEditing(false) : undefined;
    return <Connect config={config} status={status} onCancel={cancel} />;
  }

  const enqueue = (item: PlayItem) => setQueue((current) => [...current, item]);
  const show = (next: Tab) => {
    setTab(next);
    setOpened(null);
    setDetail(null);
  };
  const source = opened ?? (tab === "scenes" ? ALL : tab === "continue" ? CONTINUE : null);

  return (
    <>
      <nav>
        <div class="tabs">
          {sidebar && (
            <button type="button" aria-current={tab === "now"} onClick={() => show("now")}>
              Now playing
            </button>
          )}
          {TABS.map(([id, label]) => (
            <button type="button" key={id} aria-current={tab === id} onClick={() => show(id)}>
              {label}
            </button>
          ))}
        </div>
        {!sidebar && (
          <button type="button" class="ghost" onClick={() => setEditing(true)}>
            Server
          </button>
        )}
      </nav>
      {detail && (
        <>
          <p class="crumb">
            <button type="button" onClick={() => setDetail(null)}>
              ‹ Back
            </button>
          </p>
          <SceneDetails
            client={client}
            connection={connection}
            id={detail}
            markerSeconds={config.markerSeconds}
            onQueue={enqueue}
          />
        </>
      )}
      {/* Hidden, not removed, so Back returns to the same page, search and filters. */}
      <div hidden={!!detail}>
        {tab === "now" ? (
          playing ? (
            <SceneDetails
              client={client}
              connection={connection}
              id={playing.id}
              markerSeconds={config.markerSeconds}
              playing={playing}
              onQueue={enqueue}
            />
          ) : (
            <p class="empty">No Stash scene is playing.</p>
          )
        ) : (
          <>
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
                onQueue={(scene) => enqueue(toPlayItem(scene))}
                onDetails={setDetail}
              />
            ) : tab === "filters" ? (
              <SavedFilters client={client} onOpen={setOpened} />
            ) : tab === "markers" ? (
              <Markers
                client={client}
                connection={connection}
                limit={config.queueLimit}
                markerSeconds={config.markerSeconds}
                onQueue={enqueue}
              />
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
          </>
        )}
      </div>
      <Queue items={queue} limit={config.queueLimit} onChange={setQueue} />
    </>
  );
}
