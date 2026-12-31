import { useEffect, useState } from "preact/hooks";
import { describeError } from "../core/errors";
import { formatDuration, sceneTitle, type SceneSummary } from "../core/scene";
import { collectQueue, shuffled, withFacets, type Facets, type Source } from "../core/source";
import type { Connection, SceneQuery, StashClient } from "../core/stash";
import { play, toPlayItem } from "./actions";
import { Thumb } from "./thumb";

const PAGE_SIZE = 40;
const SORTS = [
  ["date", "Release date"],
  ["created_at", "Recently added"],
  ["last_played_at", "Recently played"],
  ["title", "Title"],
  ["rating", "Rating"],
  ["play_count", "Play count"],
  ["duration", "Duration"],
] as const;

interface Result {
  count: number;
  scenes: SceneSummary[];
}

export interface ScenesProps {
  client: StashClient;
  connection: Connection;
  source: Source;
  limit: number;
  onQueue(scene: SceneSummary): void;
  onDetails(id: string): void;
}

export function Scenes({ client, connection, source, limit, onQueue, onDetails }: ScenesProps) {
  const [search, setSearch] = useState(source.q ?? "");
  const [sort, setSort] = useState(source.sort ?? "date");
  const [facets, setFacets] = useState<Facets>({});
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const ascending = sort === "title" || sort === source.sort ? source.direction : undefined;
  const query: SceneQuery = {
    q: search,
    sort,
    direction: ascending ?? (sort === "title" ? "ASC" : "DESC"),
    sceneFilter: withFacets(source.sceneFilter, facets),
  };
  const key = JSON.stringify(query);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      client.findScenes({ ...query, page, perPage: PAGE_SIZE }).then(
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
    // `key` stands for the query, which is rebuilt on every render.
  }, [client, key, page]);

  const playList = async (target: SceneQuery, startIndex: number) => {
    try {
      const { items, total } = await collectQueue(client, target, limit);
      setNotice(total > items.length ? `Playing ${items.length} of ${total} scenes` : "");
      play(items, startIndex);
    } catch (reason) {
      setError(describeError(reason));
    }
  };

  /** Next and previous follow the list on screen. */
  const playFrom = (index: number) => {
    const position = (page - 1) * PAGE_SIZE + index;
    if (position < limit) void playList(query, position);
    else play(result!.scenes.map(toPlayItem), index);
  };

  const change = <T,>(setter: (value: T) => void) => {
    return (value: T) => {
      setter(value);
      setPage(1);
    };
  };
  const onSearch = change(setSearch);
  const onSort = change(setSort);
  const onFacets = change(setFacets);
  const pages = result ? Math.max(1, Math.ceil(result.count / PAGE_SIZE)) : 1;

  return (
    <section>
      <header>
        <input
          type="search"
          placeholder={`Search ${source.label}`}
          value={search}
          onInput={(e) => onSearch(e.currentTarget.value)}
        />
        <select value={sort} aria-label="Sort by" onChange={(e) => onSort(e.currentTarget.value)}>
          {source.sort && !SORTS.some(([value]) => value === source.sort) && (
            <option value={source.sort}>Saved order</option>
          )}
          {SORTS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" disabled={!result?.count} onClick={() => playList(query, 0)}>
          Play all
        </button>
        <button
          type="button"
          disabled={!result?.count}
          onClick={() => playList(shuffled(query), 0)}
        >
          Shuffle
        </button>
      </header>
      <div class="facets">
        <select
          aria-label="Minimum rating"
          value={facets.minRating ?? ""}
          onChange={(e) =>
            onFacets({ ...facets, minRating: Number(e.currentTarget.value) || undefined })
          }
        >
          <option value="">Any rating</option>
          {[1, 2, 3, 4, 5].map((stars) => (
            <option key={stars} value={stars}>
              {"★".repeat(stars)} and up
            </option>
          ))}
        </select>
        <select
          aria-label="Minimum resolution"
          value={facets.resolution ?? ""}
          onChange={(e) =>
            onFacets({
              ...facets,
              resolution: (e.currentTarget.value || undefined) as Facets["resolution"],
            })
          }
        >
          <option value="">Any resolution</option>
          <option value="STANDARD_HD">720p and up</option>
          <option value="FULL_HD">1080p and up</option>
          <option value="FOUR_K">4K and up</option>
        </select>
        <select
          aria-label="Played"
          value={facets.played ?? ""}
          onChange={(e) =>
            onFacets({
              ...facets,
              played: (e.currentTarget.value || undefined) as Facets["played"],
            })
          }
        >
          <option value="">Played or not</option>
          <option value="no">Not played</option>
          <option value="yes">Played</option>
        </select>
        {notice && <span role="status">{notice}</span>}
      </div>
      {error && <p role="alert">{error}</p>}
      <ul class="grid">
        {result?.scenes.map((scene, index) => (
          <li key={scene.id}>
            <button type="button" class="card" onClick={() => playFrom(index)}>
              <Thumb connection={connection} src={scene.paths.screenshot} />
              {!!scene.resume_time && !!scene.files[0]?.duration && (
                <progress value={scene.resume_time} max={scene.files[0].duration} />
              )}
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
            <div class="actions">
              <button type="button" onClick={() => play([toPlayItem(scene)])}>
                Play only
              </button>
              <button type="button" onClick={() => onQueue(scene)}>
                Add to queue
              </button>
              <button type="button" onClick={() => onDetails(scene.id)}>
                Details
              </button>
            </div>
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
    </section>
  );
}
