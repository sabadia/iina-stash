/** The rules Stash's own web player uses to record what was watched. */
export interface ActivitySink {
  /** Both resolve to whether the server took the write; one it refused is sent again. */
  addPlay(id: string): Promise<boolean>;
  saveActivity(id: string, resumeTime: number, playDuration: number): Promise<boolean>;
}

export interface ActivitySession {
  id: string;
  duration: number;
  /** A scene counts as played once this much of it has been watched. */
  minimumPlayPercent: number;
}

const SEND_EVERY = 10;
const FINISHED_AT = 0.98;

export class ActivityTracker {
  private session: ActivitySession | null = null;
  private total = 0;
  private unsent = 0;
  private position = 0;
  private sentPosition = -1;
  private playing = false;
  private counted = false;

  constructor(private readonly sink: ActivitySink) {}

  start(session: ActivitySession): void {
    this.stop();
    this.session = session;
    this.total = this.unsent = this.position = 0;
    this.sentPosition = -1;
    this.playing = this.counted = false;
  }

  /** Call once a second while the scene is loaded. */
  tick(position: number, paused: boolean): void {
    if (!this.session) return;
    this.position = position;
    if (paused) {
      if (this.playing) this.send();
      this.playing = false;
      return;
    }
    this.playing = true;
    this.total += 1;
    this.unsent += 1;
    if (this.total % SEND_EVERY === 0) this.send();
  }

  stop(): void {
    if (this.session && (this.unsent > 0 || this.position !== this.sentPosition)) this.send();
    this.session = null;
  }

  private send(): void {
    const session = this.session;
    if (!session || this.total === 0) return;
    const { duration } = session;
    if (!this.counted && (100 / duration) * this.total >= session.minimumPlayPercent) {
      this.counted = true;
      void this.sink.addPlay(session.id).then((ok) => {
        if (!ok && this.session === session) this.counted = false;
      });
    }
    const finished = duration > 0 && this.position / duration >= FINISHED_AT;
    const played = this.unsent;
    void this.sink.saveActivity(session.id, finished ? 0 : this.position, played).then((ok) => {
      if (!ok && this.session === session) this.unsent += played;
    });
    this.sentPosition = this.position;
    this.unsent = 0;
  }
}
