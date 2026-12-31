import { useEffect, useState } from "preact/hooks";
import { describeError } from "../core/errors";
import { convertSavedFilter, type SavedFilter } from "../core/saved-filter";
import { entitySource, type EntityKind, type Source } from "../core/source";
import type { Connection, Entity, StashClient } from "../core/stash";
import { Thumb } from "./thumb";

const PAGE_SIZE = 60;

interface Props {
  client: StashClient;
  onOpen(source: Source): void;
}

export function Entities({
  client,
  connection,
  kind,
  onOpen,
}: Props & { connection: Connection; kind: EntityKind }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ count: number; entities: Entity[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      client.findEntities(kind, search, page, PAGE_SIZE).then(
        (next) => !stale && setResult(next),
        (reason) => !stale && setError(describeError(reason)),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [client, kind, search, page]);

  const pages = result ? Math.max(1, Math.ceil(result.count / PAGE_SIZE)) : 1;

  return (
    <section>
      <header>
        <input
          type="search"
          placeholder={`Search ${kind}`}
          value={search}
          onInput={(e) => {
            setSearch(e.currentTarget.value);
            setPage(1);
          }}
        />
      </header>
      {error && <p role="alert">{error}</p>}
      <ul class="grid">
        {result?.entities.map((entity) => (
          <li key={entity.id}>
            <button type="button" class="card" onClick={() => onOpen(entitySource(kind, entity))}>
              <Thumb connection={connection} src={entity.image_path ?? null} />
              <span class="title">{entity.name}</span>
              <span class="meta">{entity.scene_count} scenes</span>
            </button>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <footer>
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </footer>
      )}
    </section>
  );
}

export function SavedFilters({ client, onOpen }: Props) {
  const [filters, setFilters] = useState<SavedFilter[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    client.savedFilters().then(setFilters, (reason) => setError(describeError(reason)));
  }, [client]);

  const open = (filter: SavedFilter) => {
    const converted = convertSavedFilter(filter.object_filter);
    if (!converted.ok) {
      setError(
        `"${filter.name}" uses criteria this plugin cannot run: ${converted.unsupported.join(", ")}`,
      );
      return;
    }
    onOpen({
      label: filter.name,
      sceneFilter: converted.sceneFilter,
      q: filter.find_filter?.q ?? "",
      sort: filter.find_filter?.sort ?? "date",
      direction: filter.find_filter?.direction ?? "DESC",
    });
  };

  return (
    <section>
      {error && <p role="alert">{error}</p>}
      {filters?.length === 0 && <p class="empty">No saved scene filters on this server.</p>}
      <ul class="list">
        {filters?.map((filter) => (
          <li key={filter.id}>
            <button type="button" onClick={() => open(filter)}>
              {filter.name}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
