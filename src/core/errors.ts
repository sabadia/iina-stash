export type StashErrorCode =
  "bad_url" | "unreachable" | "unauthorized" | "http" | "graphql" | "not_found" | "unsigned";

const MESSAGES: Record<StashErrorCode, string> = {
  bad_url: "Enter the address as http(s)://host, for example http://192.168.1.10:9999",
  unreachable: "Cannot reach the Stash server",
  unauthorized: "The server rejected the API key",
  http: "The server answered with an error",
  graphql: "Stash rejected the request",
  not_found: "That scene no longer exists",
  unsigned: "This Stash server does not sign stream URLs. Stash 0.32.0 or newer is required",
};

export class StashError extends Error {
  constructor(
    readonly code: StashErrorCode,
    readonly detail?: string,
  ) {
    super(detail ? `${MESSAGES[code]}: ${detail}` : MESSAGES[code]);
    this.name = "StashError";
  }
}

/** A message safe to show on screen. */
export const describeError = (error: unknown): string =>
  error instanceof StashError ? error.message : "Something went wrong";

/** A value safe to log: never a message, which may quote server text. */
export const errorCode = (error: unknown): string =>
  error instanceof StashError ? error.code : "unexpected";
