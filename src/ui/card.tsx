import type { Connection } from "../core/stash";
import { Icon, type IconName } from "./icons";
import { Thumb } from "./thumb";

export interface CardAction {
  icon: IconName;
  label: string;
  onClick(): void;
}

interface Props {
  connection: Connection;
  image: string | null;
  title: string;
  meta: string;
  /** Short text on the image: a duration or a time. */
  badge?: string | undefined;
  stars?: number | undefined;
  /** Watched part, 0 to 1. */
  progress?: number | undefined;
  actions?: CardAction[];
  onOpen(): void;
}

export function Card(props: Props) {
  const { connection, image, title, meta, badge, stars, progress, actions, onOpen } = props;
  return (
    <li class="tile">
      <button type="button" class="card" title={title} onClick={onOpen}>
        <span class="poster">
          <Thumb connection={connection} src={image} />
          <span class="hover-play">
            <Icon name="play" />
          </span>
          {!!stars && <span class="badge stars">★ {stars}</span>}
          {badge && <span class="badge time">{badge}</span>}
          {!!progress && (
            <span class="watched">
              <span style={{ width: `${Math.min(1, progress) * 100}%` }} />
            </span>
          )}
        </span>
        <span class="title">{title}</span>
        <span class="meta">{meta}</span>
      </button>
      {actions && (
        <div class="actions">
          {actions.map((action) => (
            <button
              type="button"
              key={action.label}
              aria-label={action.label}
              title={action.label}
              onClick={action.onClick}
            >
              <Icon name={action.icon} />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
