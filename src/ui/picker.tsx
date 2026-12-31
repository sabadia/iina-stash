import { useEffect, useState } from "preact/hooks";
import type { EntityKind, Picked } from "../core/source";
import type { Entity, StashClient } from "../core/stash";

interface Props {
  client: StashClient;
  kind: EntityKind;
  label: string;
  value: Picked | undefined;
  onChange(value: Picked | undefined): void;
}

/** Type a name, choose one of the matches. */
export function Picker({ client, kind, label, value, onChange }: Props) {
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState<Entity[]>([]);

  useEffect(() => {
    if (!search) {
      setMatches([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      client.findEntities(kind, search, 1, 8).then(
        (result) => !stale && setMatches(result.entities),
        () => !stale && setMatches([]),
      );
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [client, kind, search]);

  if (value) {
    return (
      <button type="button" class="chip" onClick={() => onChange(undefined)}>
        {label}: {value.name} ✕
      </button>
    );
  }
  return (
    <span class="picker">
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={search}
        onInput={(e) => setSearch(e.currentTarget.value)}
      />
      {matches.length > 0 && (
        <ul>
          {matches.map((entity) => (
            <li key={entity.id}>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  onChange({ id: entity.id, name: entity.name });
                }}
              >
                {entity.name} ({entity.scene_count})
              </button>
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}
