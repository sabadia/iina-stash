/**
 * IINA delivers plugin -> web view messages by pasting JSON into a JavaScript template literal
 * without escaping it, so a title holding a backtick or `${` would run as code. Percent-encoding
 * leaves nothing that a template literal interprets.
 */
export const encodePayload = (data: unknown): string => encodeURIComponent(JSON.stringify(data));

export const decodePayload = <T>(raw: string): T => JSON.parse(decodeURIComponent(raw)) as T;
