/** The global entry's side of talking to the player it controls. */
export interface PlayerHost {
  create(): number;
  post(player: number, name: string, data: unknown): void;
}

export interface LinkTimers {
  set(callback: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const PING_TIMEOUT_MS = 800;
const START_TIMEOUT_MS = 10_000;

/**
 * IINA runs a message listener inside the sender's own call. Sending back from within it re-enters
 * the sender's JavaScript engine, which loses its globals and later crashes IINA. So nothing here
 * sends, or resumes its caller, until a timer has let the sender's call return.
 */
export class PlayerLink {
  private player: number | null = null;
  private waiting: (() => void) | null = null;

  constructor(
    private readonly host: PlayerHost,
    private readonly timers: LinkTimers,
  ) {}

  /** Call when the player sends `pong` or `player-ready`. */
  heard(): void {
    this.waiting?.();
  }

  private answered(timeoutMs: number, ask: () => void): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = this.timers.set(() => finish(false), timeoutMs);
      const finish = (ok: boolean) => {
        this.timers.clear(timeout);
        this.waiting = null;
        this.timers.set(() => resolve(ok), 0);
      };
      this.waiting = () => finish(true);
      ask();
    });
  }

  private async ensure(): Promise<number | null> {
    const existing = this.player;
    if (
      existing !== null &&
      (await this.answered(PING_TIMEOUT_MS, () => this.host.post(existing, "ping", {})))
    ) {
      return existing;
    }
    const ready = await this.answered(START_TIMEOUT_MS, () => {
      this.player = this.host.create();
    });
    return ready ? this.player : null;
  }

  /** Resolves false when no player could be reached. */
  async send(name: string, data: unknown): Promise<boolean> {
    const player = await this.ensure();
    if (player === null) return false;
    this.host.post(player, name, data);
    return true;
  }
}
