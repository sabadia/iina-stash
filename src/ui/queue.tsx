import type { PlayItem } from "../core/protocol";
import { play } from "./actions";

export function Queue({
  items,
  limit,
  onChange,
}: {
  items: PlayItem[];
  limit: number;
  onChange(items: PlayItem[]): void;
}) {
  if (items.length === 0) return null;
  return (
    <aside class="queue">
      <details>
        <summary>Queue ({items.length})</summary>
        <ol>
          {items.map((item, index) => (
            <li key={`${item.id}-${index}`}>
              <span class="title">{item.title}</span>
              <button
                type="button"
                aria-label={`Remove ${item.title}`}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
      </details>
      <button type="button" class="primary" onClick={() => play(items.slice(0, limit))}>
        {items.length > limit ? `Play first ${limit}` : "Play queue"}
      </button>
      <button type="button" onClick={() => onChange([])}>
        Clear
      </button>
    </aside>
  );
}
