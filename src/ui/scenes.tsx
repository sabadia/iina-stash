import { useEffect, useState } from "preact/hooks";
import { describeError } from "../core/errors";
import { formatDuration, sceneTitle, type SceneSummary } from "../core/scene";
import { collectQueue, shuffled, withFacets, type Facets, type Source } from "../core/source";
import type { Connection, SceneQuery, StashClient } from "../core/stash";
import { play, toPlayItem } from "./actions";
import { Card } from "./card";
import { Picker } from "./picker";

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

  const ascending = sort === source.sort ? source.direction : undefined;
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

  /** `fromId` starts the list at that scene, so next and previous follow what is on screen. */
  const playList = async (target: SceneQuery, fromId?: string) => {
    try {
      const { items, total } = await collectQueue(client, target, limit);
      const found = fromId === undefined ? 0 : items.findIndex((item) => item.id === fromId);
      if (found >= 0) {
        setNotice(total > items.length ? `Playing ${items.length} of ${total} scenes` : "");
        play(items, found);
        return;
      }
      // Beyond the limit, or the order has changed since the page was drawn.
      const shown = result!.scenes.map(toPlayItem);
      setNotice(`Playing the ${shown.length} scenes on this page`);
      play(
        shown,
        shown.findIndex((item) => item.id === fromId),
      );
    } catch (reason) {
      setError(describeError(reason));
    }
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
        <button
          type="button"
          class="primary"
          disabled={!result?.count}
          onClick={() => playList(query)}
        >
          Play all
        </button>
        <button type="button" disabled={!result?.count} onClick={() => playList(shuffled(query))}>
          Shuffle
        </button>
      </header>
      <div class="facets">
        {(
          [
            ["performer", "performers", "Performer"],
            ["studio", "studios", "Studio"],
            ["tag", "tags", "Tag"],
          ] as const
        ).map(([field, kind, label]) => (
          <Picker
            key={field}
            client={client}
            kind={kind}
            label={label}
            value={facets[field]}
            onChange={(value) => onFacets({ ...facets, [field]: value })}
          />
        ))}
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
        {result?.scenes.map((scene) => {
          const duration = scene.files[0]?.duration;
          return (
            <Card
              key={scene.id}
              connection={connection}
              image={scene.paths.screenshot}
              title={sceneTitle(scene)}
              meta={[scene.studio?.name, scene.date].filter(Boolean).join(" · ")}
              badge={duration ? formatDuration(duration) : undefined}
              stars={scene.rating100 ? Math.round(scene.rating100 / 20) : undefined}
              progress={duration ? (scene.resume_time ?? 0) / duration : undefined}
              onOpen={() => playList(query, scene.id)}
              actions={[
                {
                  icon: "playOne",
                  label: "Play only this",
                  onClick: () => play([toPlayItem(scene)]),
                },
                { icon: "queue", label: "Add to queue", onClick: () => onQueue(scene) },
                { icon: "info", label: "Details", onClick: () => onDetails(scene.id) },
              ]}
            />
          );
        })}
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
