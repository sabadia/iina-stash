import { ActivityTracker } from "./activity";
import { describeError, errorCode } from "./errors";
import { chapters, type Chapter } from "./markers";
import type { Caption, Playback, StashClient } from "./stash";
import type { StreamRef } from "./urls";

export interface SceneState {
  id: string;
  rating100: number | null;
  oCounter: number;
  organized: boolean;
}

export interface SessionDeps {
  client(): StashClient | null;
  syncEnabled(): boolean;
  notify(message: string): void;
  log(line: string): void;
  changed(scene: SceneState | null): void;
  setChapters(list: Chapter[]): void;
  addCaptions(captions: Caption[]): void;
}

/** The Stash scene currently in the player: its activity and its editable fields. */
export class SceneSession {
  scene: SceneState | null = null;
  private pending: { ref: StreamRef; playback: Playback } | null = null;
  private readonly tracker: ActivityTracker;

  constructor(private readonly deps: SessionDeps) {
    this.tracker = new ActivityTracker({
      addPlay: (id) => this.send(id, (client) => client.addPlay(id)),
      saveActivity: (id, resume, played) =>
        this.send(id, (client) => client.saveActivity(id, resume, played)),
    });
  }

  /** From the load hook, before the file is open. */
  prepare(ref: StreamRef, playback: Playback): void {
    this.pending = { ref, playback };
  }

  /** The file is playing. */
  loaded(): void {
    const pending = this.pending;
    this.pending = null;
    if (!pending) return;
    const { ref, playback } = pending;
    this.scene = {
      id: ref.id,
      rating100: playback.rating100,
      oCounter: playback.oCounter,
      organized: playback.organized,
    };
    // A marker clip is a fragment: saving its position would lose the scene's resume point.
    if (ref.start === undefined && playback.trackActivity && this.deps.syncEnabled()) {
      this.tracker.start({
        id: ref.id,
        duration: playback.duration,
        minimumPlayPercent: playback.minimumPlayPercent,
      });
    }
    this.deps.changed(this.scene);
    const list = chapters(playback.markers);
    if (list.length) this.deps.setChapters(list);
    if (playback.captions.length) this.deps.addCaptions(playback.captions);
  }

  tick(position: number, paused: boolean): void {
    this.tracker.tick(position, paused);
  }

  /** The file is closing. */
  unload(): void {
    this.tracker.stop();
    if (!this.scene) return;
    this.scene = null;
    this.deps.changed(null);
  }

  setRating(stars: number): Promise<void> {
    const rating100 = stars > 0 ? stars * 20 : null;
    return this.edit(async (client, scene) => {
      await client.setRating(scene.id, rating100);
      scene.rating100 = rating100;
      return stars > 0 ? `Rated ${"★".repeat(stars)}` : "Rating cleared";
    });
  }

  changeOCounter(delta: 1 | -1): Promise<void> {
    return this.edit(async (client, scene) => {
      scene.oCounter = await client.changeOCounter(scene.id, delta);
      return `O-counter: ${scene.oCounter}`;
    });
  }

  toggleOrganized(): Promise<void> {
    return this.edit(async (client, scene) => {
      await client.setOrganized(scene.id, !scene.organized);
      scene.organized = !scene.organized;
      return scene.organized ? "Marked organized" : "Marked not organized";
    });
  }

  private async edit(
    change: (client: StashClient, scene: SceneState) => Promise<string>,
  ): Promise<void> {
    const scene = this.scene;
    const client = this.deps.client();
    if (!scene || !client) {
      this.deps.notify("Stash: no Stash scene is playing");
      return;
    }
    try {
      this.deps.notify(await change(client, scene));
      this.deps.changed(this.scene);
    } catch (error) {
      this.deps.log(`edit failed scene=${scene.id} code=${errorCode(error)}`);
      this.deps.notify(`Stash: ${describeError(error)}`);
    }
  }

  private send(id: string, request: (client: StashClient) => Promise<unknown>): void {
    const client = this.deps.client();
    if (!client) return;
    request(client).catch((error) =>
      this.deps.log(`sync failed scene=${id} code=${errorCode(error)}`),
    );
  }
}
