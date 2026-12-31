# Stash for IINA

[![CI](https://github.com/sabadia/iina-stash/actions/workflows/ci.yml/badge.svg)](https://github.com/sabadia/iina-stash/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/sabadia/iina-stash)](https://github.com/sabadia/iina-stash/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Browse your [Stash](https://github.com/stashapp/stash) library inside [IINA](https://iina.io), the
macOS video player, and play it as ordinary IINA playlists. Scenes keep their Stash titles, and what
you watch is saved back to Stash.

![The Stash browser window: a grid of scenes with search, filters, Play all and Shuffle](docs/images/browser.png)

<sub>Screenshots show made-up demo data.</sub>

- [Features](#features)
- [Requirements](#requirements)
- [Install](#install)
- [Connect](#connect)
- [Using the plugin](#using-the-plugin)
- [Settings](#settings)
- [Privacy and security](#privacy-and-security)
- [Troubleshooting](#troubleshooting)
- [Known limits](#known-limits)
- [Development](#development)

## Features

**Browse**

- Scenes with search, sorting, and filters for performer, studio, tag, rating, resolution and played
  state.
- Continue watching, your Stash saved filters, performers, studios, tags, groups and markers.
- A scene page with its description, performers, tags and markers, and **Open in Stash**.

**Play**

- Click any scene to play the list from there, so next and previous follow what you see.
- **Play all**, **Shuffle**, or build your own queue.
- Play markers as short clips, one after another.

**While watching**

- Resumes where Stash left off, and saves position, play time and play count the way Stash's own
  player does.
- Markers appear as chapters.
- Rate, count and mark scenes organized from the sidebar or the menu.

<img src="docs/images/sidebar.png" width="360" alt="The sidebar showing the playing scene with rating stars, O-counter, Organized and markers">

## Requirements

|         |                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------- |
| IINA    | Tested with 1.5.2                                                                                          |
| Stash   | 0.32.0 or newer. Also tested with a development build between 0.31.1 and 0.32.0 that signs its stream URLs |
| API key | Only if your server has a login                                                                            |

If your server has a login, it must **sign its stream URLs**. Older servers put your API key in the
URL instead, and the plugin refuses to play from them.

## Install

1. In IINA, open **Settings → Plugins**.
2. Choose to install from GitHub and enter:

   ```
   sabadia/iina-stash
   ```

3. Review the permissions, then make sure the plugin is enabled.

Or download `iina-stash.iinaplgz` from the
[latest release](https://github.com/sabadia/iina-stash/releases/latest) and open it with IINA.

| Permission                    | Why                                                                     |
| ----------------------------- | ----------------------------------------------------------------------- |
| Network requests, to any host | To reach your server, whose address is not known in advance             |
| File system                   | To write the playlist file and caption files to IINA's temporary folder |
| On-screen messages            | To show ratings and errors over the video                               |

IINA checks for new versions of plugins installed from GitHub when you open **Settings → Plugins**.

## Connect

1. In Stash, open **Settings → Security** and copy your API key.
2. In IINA, choose **Plugin → Stash Browser…** (<kbd>⌘</kbd><kbd>B</kbd>).
3. Enter your server address, for example `http://192.168.1.10:9999`, and the key. Include `http://`
   for a plain HTTP server, since an address without it is treated as `https://`. Leave the key empty
   if your server has no login.
4. Press **Connect**.

The address is saved in the plugin's preferences. The key is saved in the macOS Keychain.

To change either later, press **Server** at the top right of the browser window.

## Using the plugin

### Browser window

| To                                                | Do this                                          |
| ------------------------------------------------- | ------------------------------------------------ |
| Play a list from one scene                        | Click its card                                   |
| Play the whole result                             | **Play all** or **Shuffle**                      |
| Play one scene only, queue it, or see its details | Point at its card and use the three buttons      |
| Play your own queue                               | **Play queue** at the bottom                     |
| Play a saved filter                               | **Saved filters**, choose one, then **Play all** |

A playlist holds up to 1,000 scenes by default, and a notice tells you when a list was cut.

### Sidebar

Choose **Plugin → Show Plugins Panel** in a player window and open the **Stash** tab. **Now playing**
shows the current scene with rating stars, O-counter, **Organized** and its markers; clicking a marker
jumps to it. The other tabs are the same as in the browser window.

The rating, O-counter and organized controls are also under **Plugin → Stash**.

## Settings

Open the plugin's preferences in **Settings → Plugins**.

| Setting                                                    | Default |
| ---------------------------------------------------------- | ------- |
| Resume scenes where Stash left off                         | On      |
| Save resume position, play time and play count to Stash    | On      |
| Seconds to play of a marker that has no end (`0` plays on) | 30      |
| Longest playlist (1 to 5,000)                              | 1,000   |

Marker clips with an end never change a scene's saved position or play count. With the marker setting
at `0`, a marker without an end plays on and counts as normal watching. If "track activity" is off in
Stash, the plugin saves no activity.

## Privacy and security

- Your API key goes only to your server, in a request header. It is never written into a playlist or
  given to the video player, which gets a temporary signed stream URL instead.
- The plugin talks to your server and nothing else: no analytics, no third-party services.
- The plugin's own log lines hold scene ids and error codes, never titles, addresses or keys.
- IINA itself keeps a history and a recent-files list, which hold scene titles and plain server
  addresses. Clear them in IINA if that matters to you.

## Troubleshooting

| You see                                       | What it means and what to do                                                                                                                                                                   |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cannot reach the Stash server                 | Check the address and that the server is running and reachable from this Mac                                                                                                                   |
| The server rejected the API key               | Copy the key again from Stash and re-enter it under **Server**                                                                                                                                 |
| This Stash server does not sign stream URLs   | Update Stash to 0.32.0 or newer                                                                                                                                                                |
| "… uses criteria this plugin cannot run"      | That saved filter has a criterion the plugin cannot translate. It is not run, rather than run wrongly. [Open an issue](https://github.com/sabadia/iina-stash/issues) naming the criteria shown |
| "IINA cannot load this plugin" during install | Download the `.iinaplgz` from the latest release and open it with IINA                                                                                                                         |
| Nothing appears in the Plugin menu            | Enable the plugin in **Settings → Plugins**                                                                                                                                                    |

IINA's log, under **Window → Log Viewer**, is the place to look for more. Before you share it, remove
titles, addresses and stream URLs: a signed stream URL lets anyone who can reach your server play that
scene until it expires.

## Known limits

- One Stash server at a time.
- No editing of tags or other metadata, no deleting, no images or galleries.
- Video is played directly, without transcoding.
- Signed stream URLs expire, after four hours on a standard server. A scene open for longer is
  reloaded at the same place with a new one, so expect a brief pause.
- If a scene's file is missing on the server, IINA's own Online Media plugin may try its temporary URL
  with yt-dlp, and that URL then appears in IINA's log.
- IINA 1.5.2 crashed once during development when a plugin was unloaded while a player was open. Quit
  and reopen IINA after disabling or removing the plugin.
- Captions stored in Stash are loaded, but this has only been tried against a test server, not a real
  captioned library.

## Development

Needs Node 24 (the version CI uses).

```sh
npm ci
npm run check         # type check, lint, tests and build
scripts/package.sh    # builds iina-stash.iinaplgz
```

| Path                           | Holds                                                                    |
| ------------------------------ | ------------------------------------------------------------------------ |
| `src/core`                     | Logic with no dependency on IINA or a browser, which the linter enforces |
| `src/adapters`                 | IINA's HTTP, Keychain, menu and caption APIs                             |
| `src/main.ts`, `src/global.ts` | The per-player entry and the app-wide entry                              |
| `src/ui`                       | The browser window and sidebar, written with Preact                      |
| `tests`                        | Vitest, with made-up data only                                           |

To try a local build in IINA:

```sh
npm run build
/Applications/IINA.app/Contents/MacOS/iina-plugin link "$PWD"
```

Then enable it in **Settings → Plugins** and restart IINA. A linked plugin has the same identifier as
an installed copy, and IINA warns about duplicates, so remove one before using the other.

`tests/contract.test.ts` sends read-only queries to a real server when `STASH_URL` and `STASH_API_KEY`
are set, and is skipped otherwise.

### Contributing

Issues and pull requests are welcome.

- Run `npm run check` first, and commit the rebuilt `dist/`: IINA installs from it when it cannot read
  a release, and CI fails if it does not match the sources.
- Keep titles, server addresses and keys out of logs, tests and screenshots.

### Releasing

1. Raise `version` in `Info.json` and `package.json`, and raise `ghVersion` in `Info.json` by one. IINA
   offers an update only when `ghVersion` goes up.
2. Merge to `main`, then push a matching tag such as `v1.2.3` straight away: IINA offers the update as
   soon as `main` changes, but downloads the latest release. The release workflow builds and attaches
   `iina-stash.iinaplgz`.

## License

[MIT](LICENSE). This is an independent project, not affiliated with Stash or IINA.
