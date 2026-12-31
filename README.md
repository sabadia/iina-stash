# iina-stash

An [IINA](https://iina.io) plugin for browsing and playing a [Stash](https://github.com/stashapp/stash)
library on macOS. Scenes play as ordinary IINA playlists, with their Stash titles, and what you watch
is recorded back in Stash.

## Requirements

- IINA 1.5.2 (the version it is tested with).
- A Stash server that hands out signed stream URLs: Stash 0.32 or later. It is tested against a
  development build between 0.31.1 and 0.32.0.
- A Stash API key, if your server requires a login. Without a login, leave the key empty.

## Install

In IINA, open Settings, then Plugins, choose to install from GitHub, and enter `sabadia/iina-stash`.
You can also download `iina-stash.iinaplgz` from the
[latest release](https://github.com/sabadia/iina-stash/releases/latest) and open it with IINA.
IINA shows the permissions the plugin asks for: network requests, file system and on-screen messages.
Network requests are allowed to any host, because your server's address is not known in advance.

## Connect

1. Choose **Stash Browser…** in the Plugin menu (⌘B).
2. Enter the server address (for example `http://192.168.1.10:9999`) and the API key, found in Stash
   under Settings, Security.
3. Press **Connect**.

The address is saved in the plugin's preferences and the key in the macOS Keychain.

## Browse and play

- **Scenes**: search, sort, and filter by performer, studio, tag, rating, resolution and played state.
- **Continue watching**, **Saved filters**, **Performers**, **Studios**, **Tags**, **Groups**.
- **Markers**: search markers and play them as clips.
- Click a scene to play the current list from that scene. **Play all** and **Shuffle** queue the
  whole result.
- Point at a card for its buttons: play only this scene, add to the queue, or details.
- **Details** shows a scene's description, performers, tags and markers, with **Open in Stash**.

A playlist holds up to 1,000 items by default. A notice says when a list was cut.

## While playing

- The player starts at the position Stash has saved, and saves position, play time and play count
  using the same rules as Stash's own player.
- Scene markers appear as chapters.
- Captions stored in Stash are loaded. This has not been tried against a real captioned scene.
- The **Stash** sidebar tab shows the current scene, with rating, O-counter and organized controls.
  The same controls are in the Plugin menu.

## Settings

In IINA's settings for the plugin: turn resume and syncing on or off, set the longest playlist, and set
how long a marker without an end plays.

## Privacy

- The API key is sent only to your server, in a request header. It is never put in a playlist or given
  to the video player, which gets a short-lived signed stream URL instead.
- The plugin's log lines hold scene ids and error codes, never titles, addresses or keys.
- IINA keeps its own history and recent files, which list scene titles and plain server addresses.

## Limits

- One server. No editing of tags or metadata, no deleting, no images or galleries.
- Video is played directly, without transcoding.
- Signed stream URLs last four hours. A scene open for longer is reloaded with a new one at the same
  place, so expect one short pause.
- If a scene's file is missing from the server, IINA's Online Media plugin may also try its signed
  URL with yt-dlp, which then appears in IINA's log.
- IINA 1.5.2 crashed once during development when a plugin was unloaded while a player was open. Quit
  IINA after disabling or removing the plugin.

## Development

```sh
npm ci
npm run check            # types, lint, tests and build; commit the rebuilt dist/
scripts/package.sh       # builds iina-stash.iinaplgz
```

`tests/contract.test.ts` runs read-only queries against a real server when `STASH_URL` and
`STASH_API_KEY` are set.

The code under `src/core` has no dependency on IINA or the browser; adapters are in `src/adapters`,
the web views in `src/ui`.

## License

[MIT](LICENSE)
