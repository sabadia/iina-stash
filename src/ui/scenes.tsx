import { useEffect, useState } from "preact/hooks";
import { describeError } from "../core/errors";
import type { PlayItem, PlayRequest } from "../core/protocol";
import { formatDuration, sceneTitle, type SceneSummary } from "../core/scene";
import type { Connection, StashClient } from "../core/stash";
import { post } from "./bridge";
import { Thumb } from "./thumb";

const PAGE_SIZE = 40;
const SORTS = [
  ["date", "Release date"],
  ["created_at", "Recently added"],
  ["title", "Title"],
  ["rating", "Rating"],
  ["play_count", "Play count"],
  ["duration", "Duration"],
] as const;

export const toPlayItem = (scene: SceneSummary): PlayItem => ({
  id: scene.id,
  title: sceneTitle(scene),
  duration: scene.files[0]?.duration,
});

export const play = (items: PlayItem[], startIndex = 0): void => {
  const request: PlayRequest = { items, startIndex };
  post("play", request);
};

interface Result {
  count: number;
  scenes: SceneSummary[];
}

export function Scenes({ client, connection }: { client: StashClient; connection: Connection }) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<string>("date");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      const direction = sort === "title" ? "ASC" : "DESC";
      client.findScenes({ q: search, sort, direction, page, perPage: PAGE_SIZE }).then(
        (next) => {
          if (stale) return;
          setResult(next);
          setError("");
        },
        (reason) => !stale && setError(describeError(reason)),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [client, search, sort, page]);

  const pages = result ? Math.max(1, Math.ceil(result.count / PAGE_SIZE)) : 1;

  return (
    <main>
      <header>
        <input
          type="search"
          placeholder="Search scenes"
          value={search}
          onInput={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
        />
        <select
          value={sort}
          aria-label="Sort by"
          onChange={(e) => {
            setSort(e.currentTarget.value);
            setPage(1);
          }}
        >
          {SORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </header>
      {error && <p role="alert">{error}</p>}
      <ul class="grid">
        {result?.scenes.map((scene) => (
          <li key={scene.id}>
            <button type="button" class="card" onClick={() => play([toPlayItem(scene)])}>
              <Thumb connection={connection} src={scene.paths.screenshot} />
              <span class="title">{sceneTitle(scene)}</span>
              <span class="meta">
                {[
                  scene.files[0] && formatDuration(scene.files[0].duration),
                  scene.studio?.name,
                  scene.date,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {result && (
        <footer>
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {pages} · {result.count} scenes
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </footer>
      )}
    </main>
  );
}
