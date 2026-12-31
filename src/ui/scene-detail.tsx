import { useEffect, useState } from "preact/hooks";
import { describeError } from "../core/errors";
import { markerItem, markerName } from "../core/markers";
import type { EditRequest, PlayItem } from "../core/protocol";
import { formatDuration, sceneTitle } from "../core/scene";
import type { SceneState } from "../core/scene-session";
import type { Connection, SceneDetail, StashClient } from "../core/stash";
import { play } from "./actions";
import { post } from "./bridge";
import { Thumb } from "./thumb";

interface Props {
  client: StashClient;
  connection: Connection;
  id: string;
  markerSeconds: number;
  /** Set for the scene playing now, which can be edited. */
  playing?: SceneState | undefined;
  onQueue(item: PlayItem): void;
}

const edit = (action: EditRequest["action"], value = 0) => {
  const request: EditRequest = { action, value };
  post("edit", request);
};

function Controls({ scene }: { scene: SceneState }) {
  const stars = (scene.rating100 ?? 0) / 20;
  return (
    <div class="controls">
      <span role="group" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            aria-label={`${n} stars`}
            aria-pressed={stars >= n}
            onClick={() => edit("rate", stars === n ? 0 : n)}
          >
            {stars >= n ? "★" : "☆"}
          </button>
        ))}
      </span>
      <span>
        O {scene.oCounter}{" "}
        <button type="button" aria-label="Add to O-counter" onClick={() => edit("o", 1)}>
          +
        </button>
        <button type="button" aria-label="Remove from O-counter" onClick={() => edit("o", -1)}>
          −
        </button>
      </span>
      <button type="button" aria-pressed={scene.organized} onClick={() => edit("organized")}>
        {scene.organized ? "Organized ✓" : "Organized"}
      </button>
    </div>
  );
}

export function SceneDetails({ client, connection, id, markerSeconds, playing, onQueue }: Props) {
  const [scene, setScene] = useState<SceneDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setScene(null);
    setError("");
    client.sceneDetail(id).then(setScene, (reason) => setError(describeError(reason)));
  }, [client, id]);

  if (error) return <p role="alert">{error}</p>;
  if (!scene) return <p class="empty">Loading…</p>;
  const title = sceneTitle(scene);
  const duration = scene.files[0]?.duration;
  const markers = [...scene.scene_markers].sort((a, b) => a.seconds - b.seconds);

  return (
    <article class="detail">
      <Thumb connection={connection} src={scene.paths.screenshot} />
      <h2>{title}</h2>
      <p class="meta">
        {[duration && formatDuration(duration), scene.studio?.name, scene.date]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {playing && <Controls scene={playing} />}
      <p>
        {!playing && (
          <button
            type="button"
            class="primary"
            onClick={() => play([{ id: scene.id, title, duration }])}
          >
            Play
          </button>
        )}{" "}
        <button type="button" onClick={() => onQueue({ id: scene.id, title, duration })}>
          Add to queue
        </button>{" "}
        <button type="button" onClick={() => post("open", scene.id)}>
          Open in Stash
        </button>
      </p>
      {scene.performers.length > 0 && <p>{scene.performers.map((p) => p.name).join(", ")}</p>}
      {scene.tags.length > 0 && <p class="meta">{scene.tags.map((t) => t.name).join(" · ")}</p>}
      {scene.details && <p class="description">{scene.details}</p>}
      {markers.length > 0 && (
        <>
          <h3>Markers</h3>
          <button
            type="button"
            onClick={() => play(markers.map((m) => markerItem(m, scene, markerSeconds)))}
          >
            Play marker clips
          </button>
          <ul class="list">
            {markers.map((marker) => (
              <li key={marker.id}>
                <button
                  type="button"
                  onClick={() =>
                    playing
                      ? edit("seek", marker.seconds)
                      : play([{ id: scene.id, title, start: marker.seconds }])
                  }
                >
                  {formatDuration(marker.seconds)} {markerName(marker)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  );
}
