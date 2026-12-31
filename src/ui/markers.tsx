import { useEffect, useState } from "preact/hooks";
import { describeError } from "../core/errors";
import { markerItem, markerName, type SceneMarker } from "../core/markers";
import type { PlayItem } from "../core/protocol";
import { formatDuration, sceneTitle } from "../core/scene";
import type { Connection, StashClient } from "../core/stash";
import { play } from "./actions";
import { Card } from "./card";

const PAGE_SIZE = 40;

interface Props {
  client: StashClient;
  connection: Connection;
  limit: number;
  markerSeconds: number;
  onQueue(item: PlayItem): void;
}

export function Markers({ client, connection, limit, markerSeconds, onQueue }: Props) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ count: number; markers: SceneMarker[] } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      client.findMarkers(search, page, PAGE_SIZE).then(
        (next) => !stale && (setResult(next), setError("")),
        (reason) => !stale && setError(describeError(reason)),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [client, search, page]);

  const clips = (markers: SceneMarker[]) =>
    markers.map((marker) => markerItem(marker, marker.scene, markerSeconds));

  const playList = async (sort?: string, fromId?: string) => {
    try {
      const all = await client.findMarkers(search, 1, limit, sort);
      const found = fromId === undefined ? 0 : all.markers.findIndex((m) => m.id === fromId);
      if (found < 0) {
        const shown = result!.markers;
        setNotice(`Playing the ${shown.length} markers on this page`);
        play(
          clips(shown),
          shown.findIndex((m) => m.id === fromId),
        );
        return;
      }
      setNotice(
        all.count > all.markers.length ? `Playing ${all.markers.length} of ${all.count}` : "",
      );
      play(clips(all.markers), found);
    } catch (reason) {
      setError(describeError(reason));
    }
  };

  const pages = result ? Math.max(1, Math.ceil(result.count / PAGE_SIZE)) : 1;

  return (
    <section>
      <header>
        <input
          type="search"
          placeholder="Search markers"
          value={search}
          onInput={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
        />
        <button type="button" class="primary" disabled={!result?.count} onClick={() => playList()}>
          Play all
        </button>
        <button
          type="button"
          disabled={!result?.count}
          onClick={() => playList(`random_${Math.floor(Math.random() * 1e8)}`)}
        >
          Shuffle
        </button>
      </header>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <ul class="grid">
        {result?.markers.map((marker) => (
          <Card
            key={marker.id}
            connection={connection}
            image={marker.screenshot}
            title={markerName(marker)}
            meta={sceneTitle(marker.scene)}
            badge={formatDuration(marker.seconds)}
            onOpen={() => playList(undefined, marker.id)}
            actions={[
              { icon: "queue", label: "Add to queue", onClick: () => onQueue(clips([marker])[0]!) },
            ]}
          />
        ))}
      </ul>
      {result && (
        <footer>
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {pages} · {result.count} markers
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </footer>
      )}
    </section>
  );
}
