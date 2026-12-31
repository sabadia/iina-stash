"use strict";
(() => {
  // src/core/errors.ts
  var MESSAGES = {
    bad_url: "Enter the address as http(s)://host, for example http://192.168.1.10:9999",
    unreachable: "Cannot reach the Stash server",
    unauthorized: "The server rejected the API key",
    http: "The server answered with an error",
    graphql: "Stash rejected the request",
    not_found: "That scene no longer exists",
    unsigned: "This Stash server does not sign stream URLs. Stash 0.32.0 or newer is required"
  };
  var StashError = class extends Error {
    constructor(code, detail) {
      super(detail ? `${MESSAGES[code]}: ${detail}` : MESSAGES[code]);
      this.code = code;
      this.detail = detail;
      this.name = "StashError";
    }
  };
  var describeError = (error) => error instanceof StashError ? error.message : "Something went wrong";
  var errorCode = (error) => error instanceof StashError ? error.code : "unexpected";

  // src/adapters/credentials.ts
  var SERVICE = "stash";
  var ACCOUNT = "apikey";
  function loadConnection() {
    const url = iina.preferences.get("url");
    const apiKey = iina.utils.keychainRead(SERVICE, ACCOUNT);
    return typeof url === "string" && url ? { url, apiKey: apiKey || "" } : null;
  }

  // src/adapters/captions.ts
  async function addCaptions(captions, name, stillWanted, log2) {
    const apiKey = loadConnection()?.apiKey;
    for (const [index, caption] of captions.entries()) {
      const target = `@tmp/caption-${name}-${index}.vtt`;
      try {
        await iina.http.download(caption.url, target, {
          method: "GET",
          headers: apiKey ? { ApiKey: apiKey } : {},
          params: {},
          data: {}
        });
        setTimeout(() => {
          if (stillWanted()) iina.core.subtitle.loadTrack(iina.utils.resolvePath(target));
        }, 0);
      } catch (error) {
        log2(`caption failed index=${index} code=${errorCode(error)}`);
      }
    }
  }

  // src/adapters/config.ts
  function wholeNumber(key, fallback, max, min = 1) {
    const value = Math.floor(Number(iina.preferences.get(key) ?? fallback));
    return value >= min ? Math.min(value, max) : fallback;
  }
  function uiConfig() {
    const connection = loadConnection();
    return {
      url: connection?.url ?? "",
      apiKey: connection?.apiKey ?? "",
      connected: connection !== null,
      queueLimit: wholeNumber("queue_limit", 1e3, 5e3),
      markerSeconds: wholeNumber("marker_seconds", 30, 3600, 0)
    };
  }
  function openInStash(id) {
    const url = loadConnection()?.url;
    if (url && /^\d+$/.test(id)) iina.utils.open(`${url}/scenes/${id}`);
  }

  // src/adapters/iina-transport.ts
  var TIMEOUT_MS = 2e4;
  var iinaTransport = (url, apiKey, body) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
    const done = (response) => {
      setTimeout(() => {
        clearTimeout(timer);
        if (response?.statusCode) resolve({ status: response.statusCode, body: response.data });
        else reject(new Error("network"));
      }, 0);
    };
    iina.http.post(url, {
      // Lower case: IINA's HTTP library only sends JSON when the header is spelled this way.
      headers: { "content-type": "application/json", ApiKey: apiKey },
      params: {},
      data: body
    }).then(done, done);
  });

  // src/adapters/stash-menu.ts
  function renderStashMenu(menu2, session2, scene) {
    const stash = menu2.item("Stash");
    const rating = menu2.item("Rating");
    for (const stars of [1, 2, 3, 4, 5]) {
      rating.addSubMenuItem(
        menu2.item("\u2605".repeat(stars), () => void session2.setRating(stars), {
          selected: scene?.rating100 === stars * 20
        })
      );
    }
    rating.addSubMenuItem(menu2.item("Clear", () => void session2.setRating(0)));
    stash.addSubMenuItem(rating);
    stash.addSubMenuItem(menu2.item("Add to O-counter", () => void session2.changeOCounter(1)));
    stash.addSubMenuItem(menu2.item("Remove from O-counter", () => void session2.changeOCounter(-1)));
    stash.addSubMenuItem(
      menu2.item("Organized", () => void session2.toggleOrganized(), {
        selected: scene?.organized ?? false
      })
    );
    menu2.removeAllItems();
    menu2.addItem(stash);
    menu2.forceUpdate();
  }

  // src/core/bridge.ts
  var encodePayload = (data) => encodeURIComponent(JSON.stringify(data));

  // src/core/m3u.ts
  var oneLine = (text) => text.replace(/[\u0000-\u001f\u2028\u2029]+/g, " ").trim();
  function buildM3u(entries) {
    const lines = entries.map((entry) => {
      const seconds = entry.duration ? Math.round(entry.duration) : -1;
      return `#EXTINF:${seconds},${oneLine(entry.title)}
${entry.url}`;
    });
    return `#EXTM3U
${lines.join("\n")}
`;
  }

  // src/core/urls.ts
  var ADDRESS = /^(https?):\/\/([^/?#\s@]+)(\/[^?#\s]*)?(?=$|[?#])/i;
  function rebase(baseUrl, serverUrl) {
    const match = ADDRESS.exec(serverUrl);
    if (!match) throw new StashError("bad_url");
    const origin = ADDRESS.exec(baseUrl);
    if (!origin) throw new StashError("bad_url");
    const rest = serverUrl.slice(`${match[1]}://${match[2]}`.length);
    return `${origin[1]}://${origin[2]}${rest}`;
  }
  function streamUrl(baseUrl, ref) {
    const url = `${baseUrl}/scene/${ref.id}/stream`;
    if (ref.start === void 0) return url;
    return ref.end === void 0 ? `${url}#t=${ref.start}` : `${url}#t=${ref.start},${ref.end}`;
  }
  function parseStreamUrl(baseUrl, url) {
    const prefix = `${baseUrl}/scene/`;
    if (!baseUrl || !url.startsWith(prefix)) return null;
    const match = /^(\d+)\/stream(?:#t=(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?)?$/.exec(
      url.slice(prefix.length)
    );
    if (!match) return null;
    const ref = { id: match[1] };
    if (match[2] !== void 0) ref.start = Number(match[2]);
    if (match[3] !== void 0) ref.end = Number(match[3]);
    return ref;
  }
  function expiryOf(url) {
    const match = /[?&]expires=(\d+)/.exec(url);
    return match ? Number(match[1]) : void 0;
  }

  // src/core/playback.ts
  var REFRESH_MARGIN = 10;
  var PlaybackController = class {
    constructor(deps) {
      this.deps = deps;
      this.pendingIndex = null;
      this.repause = false;
    }
    play(items, startIndex = 0) {
      const base = this.deps.baseUrl();
      if (!base || items.length === 0) return;
      const index = Math.min(Math.max(0, startIndex), items.length - 1);
      const path = this.deps.player.writeQueue(
        buildM3u(
          items.map((item) => ({
            title: item.title,
            duration: item.duration,
            url: streamUrl(base, item)
          }))
        )
      );
      if (this.deps.player.isIdle()) {
        this.pendingIndex = index;
        this.deps.player.open(path);
      } else {
        this.pendingIndex = null;
        this.deps.player.command("loadlist", [path, "replace"]);
        this.deps.player.command("playlist-play-index", [String(index)]);
        this.deps.player.reveal();
      }
    }
    /** True once after a paused file was opened again: IINA resumes whatever it loads. */
    takeRepause() {
      const repause = this.repause;
      this.repause = false;
      return repause;
    }
    /** Whether the playing file's address is about to stop working. */
    expiring() {
      return this.refreshAt !== void 0 && this.deps.now() >= this.refreshAt;
    }
    /**
     * Opens the current entry again with a new address, where it was. Seeking an expired address
     * fails, and mpv takes that for the end of the file and moves on.
     */
    reopen(position, paused) {
      const index = this.deps.player.getNumber("playlist-pos");
      this.refreshAt = void 0;
      this.reopening = { index, position, paused };
      this.deps.player.command("playlist-play-index", [String(index)]);
    }
    /** mpv's on_load hook: swaps the stored address for a signed one. */
    async onLoad() {
      const { player: player2 } = this.deps;
      this.deps.loading();
      this.refreshAt = void 0;
      const ref = parseStreamUrl(this.deps.baseUrl(), player2.getString("stream-open-filename"));
      if (!ref) return;
      const pending = this.pendingIndex;
      this.pendingIndex = null;
      if (pending !== null && player2.getNumber("playlist-pos") !== pending) {
        player2.command("playlist-play-index", [String(pending)]);
        return;
      }
      const reopening = this.reopening?.index === player2.getNumber("playlist-pos") ? this.reopening : void 0;
      this.reopening = void 0;
      player2.set("file-local-options/ytdl", false);
      try {
        const playback = await this.deps.resolve(ref.id);
        player2.set("stream-open-filename", playback.streamUrl);
        const resume = this.deps.resumeEnabled() ? playback.resumeTime : void 0;
        const start = reopening?.position ?? ref.start ?? resume;
        this.repause = !!reopening?.paused;
        if (start !== void 0) player2.set("file-local-options/start", String(start));
        if (ref.end !== void 0) player2.set("file-local-options/end", String(ref.end));
        this.deps.prepared(ref, playback);
        const expires = expiryOf(playback.streamUrl);
        if (expires !== void 0 && expires - this.deps.now() > REFRESH_MARGIN) {
          this.refreshAt = expires - REFRESH_MARGIN;
        }
      } catch (error) {
        this.deps.log(`load failed scene=${ref.id} code=${errorCode(error)}`);
        this.deps.failed();
        player2.notify(`Stash: ${describeError(error)}`);
        const code = errorCode(error);
        if (code === "unreachable" || code === "unauthorized") {
          player2.command("stop", ["keep-playlist"]);
        }
      }
    }
  };

  // src/core/activity.ts
  var SEND_EVERY = 10;
  var FINISHED_AT = 0.98;
  var ActivityTracker = class {
    constructor(sink) {
      this.sink = sink;
      this.session = null;
      this.total = 0;
      this.unsent = 0;
      this.position = 0;
      this.sentPosition = -1;
      this.playing = false;
      this.counted = false;
    }
    start(session2) {
      this.stop();
      this.session = session2;
      this.total = this.unsent = this.position = 0;
      this.sentPosition = -1;
      this.playing = this.counted = false;
    }
    /** Call once a second while the scene is loaded. */
    tick(position, paused) {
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
    stop() {
      if (this.session && (this.unsent > 0 || this.position !== this.sentPosition)) this.send();
      this.session = null;
    }
    send() {
      const session2 = this.session;
      if (!session2 || this.total === 0) return;
      const { duration } = session2;
      if (!this.counted && 100 / duration * this.total >= session2.minimumPlayPercent) {
        this.counted = true;
        void this.sink.addPlay(session2.id).then((ok) => {
          if (!ok && this.session === session2) this.counted = false;
        });
      }
      const finished = duration > 0 && this.position / duration >= FINISHED_AT;
      const played = this.unsent;
      void this.sink.saveActivity(session2.id, finished ? 0 : this.position, played).then((ok) => {
        if (!ok && this.session === session2) this.unsent += played;
      });
      this.sentPosition = this.position;
      this.unsent = 0;
    }
  };

  // src/core/markers.ts
  var markerName = (marker) => marker.title.trim() || marker.primary_tag.name;
  function chapters(markers) {
    const list = [...markers].sort((a, b) => a.seconds - b.seconds).map((marker) => ({ title: markerName(marker), time: marker.seconds }));
    if (list.length && list[0].time > 0) list.unshift({ title: "Start", time: 0 });
    return list;
  }

  // src/core/scene-session.ts
  var SceneSession = class {
    constructor(deps) {
      this.deps = deps;
      this.scene = null;
      this.pending = null;
      /** Set while the same scene is being opened again, so its watching carries on. */
      this.held = false;
      this.tracker = new ActivityTracker({
        addPlay: (id) => this.send(id, (client2) => client2.addPlay(id)),
        saveActivity: (id, resume, played) => this.send(id, (client2) => client2.saveActivity(id, resume, played))
      });
    }
    /** From the load hook, before the file is open. */
    prepare(ref, playback) {
      this.pending = { ref, playback };
    }
    hold() {
      this.held = true;
    }
    /** The scene did not open again after all. */
    release() {
      if (!this.held) return;
      this.held = false;
      this.unload();
    }
    /** Another file is loading, so an earlier one that never opened is forgotten. */
    discard() {
      this.pending = null;
    }
    /** The file is playing. */
    loaded() {
      const pending = this.pending;
      this.pending = null;
      const held = this.held;
      this.held = false;
      if (held && pending?.ref.id === this.scene?.id) {
        if (pending) this.show(pending.playback);
        return;
      }
      if (held) this.unload();
      if (!pending) return;
      const { ref, playback } = pending;
      this.scene = {
        id: ref.id,
        rating100: playback.rating100,
        oCounter: playback.oCounter,
        organized: playback.organized
      };
      if (ref.end === void 0 && playback.trackActivity && this.deps.syncEnabled()) {
        this.tracker.start({
          id: ref.id,
          duration: playback.duration,
          minimumPlayPercent: playback.minimumPlayPercent
        });
      }
      this.deps.changed(this.scene);
      this.show(playback);
    }
    /** What the player forgets whenever a file is opened. */
    show(playback) {
      const list = chapters(playback.markers);
      if (list.length) this.deps.setChapters(list);
      if (playback.captions.length) this.deps.addCaptions(playback.captions);
    }
    tick(position, paused) {
      this.tracker.tick(position, paused);
    }
    /** The file is closing. */
    unload() {
      if (this.held) return;
      this.pending = null;
      this.tracker.stop();
      if (!this.scene) return;
      this.scene = null;
      this.deps.changed(null);
    }
    setRating(stars) {
      const rating100 = stars > 0 ? stars * 20 : null;
      return this.edit(async (client2, scene) => {
        await client2.setRating(scene.id, rating100);
        scene.rating100 = rating100;
        return stars > 0 ? `Rated ${"\u2605".repeat(stars)}` : "Rating cleared";
      });
    }
    changeOCounter(delta) {
      return this.edit(async (client2, scene) => {
        scene.oCounter = await client2.changeOCounter(scene.id, delta);
        return `O-counter: ${scene.oCounter}`;
      });
    }
    toggleOrganized() {
      return this.edit(async (client2, scene) => {
        await client2.setOrganized(scene.id, !scene.organized);
        scene.organized = !scene.organized;
        return scene.organized ? "Marked organized" : "Marked not organized";
      });
    }
    async edit(change) {
      const scene = this.scene;
      const client2 = this.deps.client();
      if (!scene || !client2) {
        this.deps.notify("Stash: no Stash scene is playing");
        return;
      }
      try {
        this.deps.notify(await change(client2, scene));
        this.deps.changed(this.scene);
      } catch (error) {
        this.deps.log(`edit failed scene=${scene.id} code=${errorCode(error)}`);
        this.deps.notify(`Stash: ${describeError(error)}`);
      }
    }
    /** Resolves to whether the server took it. */
    async send(id, request) {
      const client2 = this.deps.client();
      if (!client2) return false;
      try {
        await request(client2);
        return true;
      } catch (error) {
        this.deps.log(`sync failed scene=${id} code=${errorCode(error)}`);
        return false;
      }
    }
  };

  // src/core/stash.ts
  var ENTITIES = {
    performers: { field: "findPerformers", type: "performer", extra: "image_path" },
    studios: { field: "findStudios", type: "studio", extra: "image_path" },
    tags: { field: "findTags", type: "tag", extra: "image_path" },
    groups: { field: "findGroups", type: "group", extra: "image_path: front_image_path" }
  };
  var MARKER = "id title seconds end_seconds primary_tag { name }";
  var SUMMARY = `id title date rating100 play_count resume_time
  studio { name } performers { name } files { basename duration height } paths { screenshot }`;
  var StashClient = class {
    constructor(connection, transport) {
      this.connection = connection;
      this.transport = transport;
    }
    async query(query, variables = {}) {
      let response;
      try {
        response = await this.transport(`${this.connection.url}/graphql`, this.connection.apiKey, {
          query,
          variables
        });
      } catch {
        throw new StashError("unreachable");
      }
      if (response.status === 401 || response.status === 403) throw new StashError("unauthorized");
      const body = response.body;
      if (body?.errors?.length) throw new StashError("graphql", body.errors[0].message);
      if (response.status !== 200 || !body?.data) {
        throw new StashError("http", String(response.status));
      }
      return body.data;
    }
    async version() {
      const data = await this.query("{ version { version } }");
      return data.version.version;
    }
    async scenes(query, fields) {
      const data = await this.query(
        `query Scenes($filter: FindFilterType, $scene_filter: SceneFilterType) {
        findScenes(filter: $filter, scene_filter: $scene_filter) { count scenes { ${fields} } }
      }`,
        {
          filter: {
            q: query.q ?? "",
            page: query.page ?? 1,
            per_page: query.perPage ?? 40,
            sort: query.sort ?? "date",
            direction: query.direction ?? "DESC"
          },
          scene_filter: query.sceneFilter ?? {}
        }
      );
      return data.findScenes;
    }
    findScenes(query) {
      return this.scenes(query, SUMMARY);
    }
    /** Only what a playlist entry needs, so a thousand of them stay small. */
    findSceneRefs(query) {
      return this.scenes(query, "id title files { basename duration }");
    }
    async findEntities(kind, q, page, perPage) {
      const { field, type, extra } = ENTITIES[kind];
      const data = await this.query(
        `query Entities($filter: FindFilterType) {
        ${field}(filter: $filter) { count ${type}s { id name scene_count ${extra} } }
      }`,
        { filter: { q, page, per_page: perPage, sort: "scenes_count", direction: "DESC" } }
      );
      const result = data[field];
      return { count: result.count, entities: result[`${type}s`] };
    }
    async savedFilters() {
      const data = await this.query(
        `{ findSavedFilters(mode: SCENES) {
          id name find_filter { q sort direction } object_filter
        } }`
      );
      return data.findSavedFilters;
    }
    /** What is needed just before a scene opens: a fresh signed URL and its current state. */
    async playback(id) {
      const data = await this.query(
        `query Playback($id: ID!) {
        findScene(id: $id) {
          resume_time rating100 o_counter organized files { duration } paths { stream caption }
          scene_markers { ${MARKER} } captions { language_code caption_type }
        }
        configuration { ui }
      }`,
        { id }
      );
      const scene = data.findScene;
      if (!scene?.paths.stream) throw new StashError("not_found");
      const stream = scene.paths.stream;
      const unsigned = !!this.connection.apiKey && !/[?&]signature=/.test(stream);
      if (unsigned || /[?&]apikey=/i.test(stream)) {
        throw new StashError("unsigned");
      }
      const ui = data.configuration.ui;
      return {
        streamUrl: rebase(this.connection.url, stream),
        resumeTime: scene.resume_time ?? 0,
        duration: scene.files[0]?.duration ?? 0,
        rating100: scene.rating100,
        oCounter: scene.o_counter ?? 0,
        organized: scene.organized,
        trackActivity: ui.trackActivity ?? true,
        minimumPlayPercent: ui.minimumPlayPercent ?? 0,
        markers: scene.scene_markers,
        captions: (scene.paths.caption ? scene.captions ?? [] : []).map((caption) => ({
          language: caption.language_code,
          url: `${rebase(this.connection.url, scene.paths.caption)}?${[
            `lang=${encodeURIComponent(caption.language_code)}`,
            `type=${encodeURIComponent(caption.caption_type)}`
          ].join("&")}`
        }))
      };
    }
    async sceneDetail(id) {
      const data = await this.query(
        `query Detail($id: ID!) {
        findScene(id: $id) {
          id title date details rating100 o_counter organized resume_time studio { name }
          performers { id name } tags { id name } scene_markers { ${MARKER} }
          files { basename duration height } paths { screenshot }
        }
      }`,
        { id }
      );
      if (!data.findScene) throw new StashError("not_found");
      return data.findScene;
    }
    async findMarkers(q, page, perPage, sort = "created_at") {
      const data = await this.query(
        `query Markers($filter: FindFilterType) {
        findSceneMarkers(filter: $filter) {
          count
          scene_markers { ${MARKER} screenshot scene { id title files { basename } } }
        }
      }`,
        { filter: { q, page, per_page: perPage, sort, direction: "DESC" } }
      );
      const { count, scene_markers } = data.findSceneMarkers;
      return { count, markers: scene_markers };
    }
    async saveActivity(id, resumeTime, playDuration) {
      await this.query(
        `mutation Activity($id: ID!, $resume: Float, $played: Float) {
        sceneSaveActivity(id: $id, resume_time: $resume, playDuration: $played)
      }`,
        { id, resume: resumeTime, played: playDuration }
      );
    }
    async addPlay(id) {
      await this.query("mutation Play($id: ID!) { sceneAddPlay(id: $id) { count } }", { id });
    }
    async setRating(id, rating100) {
      await this.update({ id, rating100 });
    }
    async setOrganized(id, organized) {
      await this.update({ id, organized });
    }
    async update(input) {
      await this.query(
        "mutation Update($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }",
        {
          input
        }
      );
    }
    /** Returns the new count. */
    async changeOCounter(id, delta) {
      const field = delta > 0 ? "sceneAddO" : "sceneDeleteO";
      const data = await this.query(
        `mutation O($id: ID!) { ${field}(id: $id) { count } }`,
        { id }
      );
      return data[field].count;
    }
  };

  // src/main.ts
  var { core, mpv, file, utils, preferences, menu, event, sidebar, console: log } = iina;
  var { global: host } = iina;
  var QUEUE_FILE = `@tmp/queue-${Date.now()}-${Math.floor(Math.random() * 1e6)}.m3u8`;
  var player = {
    isIdle: () => core.status.idle,
    writeQueue(content) {
      file.write(QUEUE_FILE, content);
      return utils.resolvePath(QUEUE_FILE);
    },
    open: (path) => core.open(path),
    getString: (name) => mpv.getString(name) ?? "",
    getNumber: (name) => mpv.getNumber(name),
    set: (name, value) => mpv.set(name, value),
    command: (name, args) => mpv.command(name, args),
    notify: (message) => core.osd(message),
    reveal() {
      core.window.miniaturized = false;
      mpv.set("pause", false);
    }
  };
  function client() {
    const connection = loadConnection();
    return connection ? new StashClient(connection, iinaTransport) : null;
  }
  var session = new SceneSession({
    client,
    syncEnabled: () => preferences.get("sync_activity") !== false,
    notify: (message) => core.osd(message),
    log: (line) => log.log(line),
    changed(scene) {
      updateMenu(scene);
      sendToSidebar("now", scene);
    },
    setChapters: (list) => mpv.set("chapter-list", list),
    addCaptions(captions) {
      const id = session.scene?.id;
      if (!id) return;
      const name = `${host.getLabel() ?? "player"}-${id}`;
      const stillWanted = () => session.scene?.id === id;
      void addCaptions(captions, name, stillWanted, (line) => log.log(line));
    }
  });
  var controller = new PlaybackController({
    player,
    baseUrl: () => loadConnection()?.url ?? "",
    resolve: (id) => client()?.playback(id) ?? Promise.reject(new StashError("unauthorized")),
    prepared: (ref, playback) => session.prepare(ref, playback),
    loading: () => session.discard(),
    failed: () => session.release(),
    now: () => Date.now() / 1e3,
    resumeEnabled: () => preferences.get("resume") !== false,
    log: (line) => log.log(line)
  });
  mpv.addHook("on_load", 50, async (next) => {
    try {
      await controller.onLoad();
    } catch (error) {
      log.error(`load hook failed code=${errorCode(error)}`);
    } finally {
      next?.();
    }
  });
  mpv.addHook("on_unload", 50, () => {
    session.tick(mpv.getNumber("time-pos"), core.status.paused);
    session.unload();
  });
  event.on("iina.file-loaded", () => {
    session.loaded();
    sendConfig();
    if (controller.takeRepause()) setTimeout(() => core.pause(), 200);
  });
  event.on("iina.window-will-close", () => session.unload());
  setInterval(() => {
    if (!session.scene || core.status.idle) return;
    const position = mpv.getNumber("time-pos");
    session.tick(position, core.status.paused);
    if (controller.expiring()) {
      session.hold();
      controller.reopen(position, core.status.paused);
    }
  }, 1e3);
  function updateMenu(scene) {
    setTimeout(() => renderStashMenu(menu, session, scene), 0);
  }
  updateMenu(null);
  function sendToSidebar(name, data) {
    if (sidebarLoaded) sidebar.postMessage(name, encodePayload(data));
  }
  var sentConfig = "";
  function sendConfig() {
    if (!sidebarLoaded) return;
    const config = uiConfig();
    const next = JSON.stringify(config);
    if (next === sentConfig) return;
    sentConfig = next;
    sendToSidebar("config", config);
  }
  function edit({ action, value }) {
    if (action === "seek") core.seekTo(value);
    else if (action === "rate") void session.setRating(value);
    else if (action === "o") void session.changeOCounter(value < 0 ? -1 : 1);
    else void session.toggleOrganized();
  }
  var sidebarLoaded = false;
  event.on("iina.window-loaded", () => {
    sidebar.loadFile("dist/ui/sidebar.html");
    sidebar.onMessage("ready", () => {
      setTimeout(() => {
        sidebarLoaded = true;
        sentConfig = "";
        sendConfig();
        sendToSidebar("now", session.scene);
      }, 0);
    });
    sidebar.onMessage("play", (request) => {
      setTimeout(() => controller.play(request.items, request.startIndex), 0);
    });
    sidebar.onMessage("edit", (request) => setTimeout(() => edit(request), 0));
    sidebar.onMessage("open", (id) => openInStash(id));
  });
  host.onMessage("play", (request) => {
    setTimeout(() => controller.play(request.items, request.startIndex), 0);
  });
  host.onMessage("ping", () => {
    setTimeout(() => host.postMessage("pong", {}), 0);
  });
  if (host.getLabel() === "stash") {
    setTimeout(() => host.postMessage("player-ready", {}), 0);
  }
})();
