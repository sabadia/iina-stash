"use strict";
(() => {
  // src/adapters/credentials.ts
  var SERVICE = "stash";
  var ACCOUNT = "apikey";
  function loadConnection() {
    const url = iina.preferences.get("url");
    const apiKey = iina.utils.keychainRead(SERVICE, ACCOUNT);
    return typeof url === "string" && url ? { url, apiKey: apiKey || "" } : null;
  }
  function saveConnection({ url, apiKey }) {
    if (!iina.utils.keychainWrite(SERVICE, ACCOUNT, apiKey)) return false;
    iina.preferences.set("url", url);
    iina.preferences.sync();
    return true;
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

  // src/core/bridge.ts
  var encodePayload = (data) => encodeURIComponent(JSON.stringify(data));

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

  // src/core/player-link.ts
  var PING_TIMEOUT_MS = 800;
  var START_TIMEOUT_MS = 1e4;
  var PlayerLink = class {
    constructor(host2, timers) {
      this.host = host2;
      this.timers = timers;
      this.player = null;
      this.waiting = null;
    }
    /** Call when the player sends `pong` or `player-ready`. */
    heard() {
      this.waiting?.();
    }
    answered(timeoutMs, ask) {
      return new Promise((resolve) => {
        const timeout = this.timers.set(() => finish(false), timeoutMs);
        const finish = (ok) => {
          this.timers.clear(timeout);
          this.waiting = null;
          this.timers.set(() => resolve(ok), 0);
        };
        this.waiting = () => finish(true);
        ask();
      });
    }
    async ensure() {
      const existing = this.player;
      if (existing !== null && await this.answered(PING_TIMEOUT_MS, () => this.host.post(existing, "ping", {}))) {
        return existing;
      }
      const ready = await this.answered(START_TIMEOUT_MS, () => {
        this.player = this.host.create();
      });
      return ready ? this.player : null;
    }
    /** Resolves false when no player could be reached. */
    async send(name, data) {
      const player = await this.ensure();
      if (player === null) return false;
      this.host.post(player, name, data);
      return true;
    }
  };

  // src/core/urls.ts
  var ADDRESS = /^(https?):\/\/([^/?#\s@]+)(\/[^?#\s]*)?(?=$|[?#])/i;
  function normalizeBaseUrl(input) {
    const trimmed = input.trim();
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const match = ADDRESS.exec(withScheme);
    if (!match) throw new StashError("bad_url");
    const scheme = match[1].toLowerCase();
    const host2 = match[2].toLowerCase().replace(scheme === "https" ? /:443$/ : /:80$/, "");
    const prefix = (match[3] ?? "").replace(/\/+$/, "").replace(/\/graphql$/i, "");
    return `${scheme}://${host2}${prefix}`;
  }
  function rebase(baseUrl, serverUrl) {
    const match = ADDRESS.exec(serverUrl);
    if (!match) throw new StashError("bad_url");
    const origin = ADDRESS.exec(baseUrl);
    if (!origin) throw new StashError("bad_url");
    const rest = serverUrl.slice(`${match[1]}://${match[2]}`.length);
    return `${origin[1]}://${origin[2]}${rest}`;
  }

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

  // src/global.ts
  var { global: host, menu, standaloneWindow: browser, console: log } = iina;
  var browserLoaded = false;
  var link = new PlayerLink(
    {
      create: () => host.createPlayerInstance({ label: "stash", enablePlugins: true }),
      post: (player, name, data) => host.postMessage(player, name, data)
    },
    { set: setTimeout, clear: (handle) => clearTimeout(handle) }
  );
  host.onMessage("pong", () => link.heard());
  host.onMessage("player-ready", () => link.heard());
  var send = (name, data) => browser.postMessage(name, encodePayload(data));
  var sendConfig = () => send("config", uiConfig());
  async function connect(request) {
    try {
      const url = normalizeBaseUrl(request.url);
      const stored = loadConnection();
      const apiKey = request.apiKey.trim() || (stored?.url === url ? stored.apiKey : "");
      const started = Date.now();
      const version = await new StashClient({ url, apiKey }, iinaTransport).version();
      const answered = Date.now();
      const saved = saveConnection({ url, apiKey });
      log.log(`connect server_ms=${answered - started} keychain_ms=${Date.now() - answered}`);
      if (!saved) {
        return { ok: false, message: "Could not save the key in the Keychain" };
      }
      return { ok: true, message: `Connected to Stash ${version}` };
    } catch (error) {
      log.log(`connect failed code=${errorCode(error)}`);
      return { ok: false, message: describeError(error) };
    }
  }
  function openBrowser() {
    if (!browserLoaded) {
      browser.loadFile("dist/ui/window.html");
      browser.onMessage("ready", () => setTimeout(sendConfig, 0));
      browser.onMessage("connect", (request) => {
        void connect(request).then((result) => {
          send("connect-result", result);
          if (result.ok) sendConfig();
        });
      });
      browser.onMessage("play", (request) => {
        void link.send("play", request).then((sent) => {
          if (!sent) log.error("no player answered");
        });
      });
      browser.onMessage("open", (id) => openInStash(id));
      browser.setProperty({ title: "Stash", resizable: true });
      browser.setFrame(1100, 760);
      browserLoaded = true;
    }
    browser.open();
  }
  menu.addItem(menu.item("Stash Browser\u2026", openBrowser, { keyBinding: "Meta+B" }));
})();
