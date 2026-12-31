# M0: what was verified inside IINA

Run on IINA 1.5.2 (build 184, mpv 0.41.0) with a throwaway plugin, against a local fake server that
served a synthetic clip and logged request headers. Web view and Keychain checks ran against a real
Stash server. The spike plugin was removed afterwards.

## Works

| Behaviour                                            | Observed                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| `core.open` of a generated `.m3u8` on an idle player | Playlist titles shown, including commas, backticks, `${}` and non-ASCII         |
| `mpv` `loadlist` on a busy player                    | Replaces the playlist with titles                                               |
| Start at item N                                      | `loadlist` followed by `playlist-play-index`; the first item is never requested |
| `playlist-start` with `loadlist`                     | **Ignored.** Do not use                                                         |
| Async `on_load` hook                                 | mpv waits for it; a 1 s network call inside it is fine                          |
| Replacing `stream-open-filename` in the hook         | The playlist, `path` and IINA history keep the original URL                     |
| Per-file start position                              | Applied                                                                         |
| Auto-advance, seek                                   | Work                                                                            |
| `chapter-list` set by the plugin                     | Shows up in `core.getChapters()`                                                |
| Keychain write, read, overwrite                      | Work from the global entry                                                      |
| Web view `fetch` to Stash with an `ApiKey` header    | Works, for GraphQL and thumbnails                                               |
| `core.window.visible`                                | Reports occlusion, not whether the window is open                               |

## Where the API key must not go

IINA and mpv log property values when logging is on:

- `mpv.set` with a string writes the value to `iina.log` and `mpv.log`.
- `mpv.set` with an array keeps it out of `iina.log` but it still lands in `mpv.log`.

So an `ApiKey` HTTP header set through mpv is **not** used.

## Decision

The playlist holds plain `/scene/<id>/stream` URLs with no secrets. Just before mpv opens one, the
`on_load` hook asks Stash for that scene's signed stream URL and swaps it in. The API key stays in
the plugin's own HTTP calls and never reaches mpv.

- Signed URLs expire after 4 hours, which is why they are resolved per load and never stored.
- A signed URL does appear in the logs. It grants one scene until it expires.
- Signed URLs need Stash 0.32.0 or newer (or a development build that has them). On a server whose
  `paths.stream` has no `signature`, the plugin reports that and does not fall back to a URL that
  carries the API key.

## Not verified here

- Seeking in a large file played from the real server.
- Per-file start position against IINA's own saved resume position.
- Behaviour when a file stays paused past the 4 hour expiry.
