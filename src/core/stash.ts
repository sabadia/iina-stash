import { StashError } from "./errors";
import type { Marker, SceneMarker } from "./markers";
import type { SavedFilter } from "./saved-filter";
import type { SceneSummary } from "./scene";
import type { EntityKind } from "./source";
import { rebase } from "./urls";

export interface TransportResponse {
  status: number;
  body: unknown;
}

/** Posts one GraphQL request. Rejects only when no HTTP answer arrived. */
export type Transport = (
  url: string,
  apiKey: string,
  body: { query: string; variables: Record<string, unknown> },
) => Promise<TransportResponse>;

export interface Connection {
  url: string;
  apiKey: string;
}

export interface SceneQuery {
  q?: string;
  page?: number;
  perPage?: number;
  sort?: string;
  direction?: "ASC" | "DESC";
  sceneFilter?: Record<string, unknown>;
}

export interface SceneRef {
  id: string;
  title: string | null;
  files: { basename: string; duration: number }[];
}

export interface Entity {
  id: string;
  name: string;
  scene_count: number;
  image_path?: string | null;
}

const ENTITIES: Record<EntityKind, { field: string; type: string; extra: string }> = {
  performers: { field: "findPerformers", type: "performer", extra: "image_path" },
  studios: { field: "findStudios", type: "studio", extra: "image_path" },
  tags: { field: "findTags", type: "tag", extra: "image_path" },
  groups: { field: "findGroups", type: "group", extra: "image_path: front_image_path" },
};

export interface Playback {
  streamUrl: string;
  resumeTime: number;
  duration: number;
  rating100: number | null;
  oCounter: number;
  organized: boolean;
  trackActivity: boolean;
  minimumPlayPercent: number;
  markers: Marker[];
  captions: Caption[];
}

export interface Caption {
  url: string;
  language: string;
}

export interface SceneDetail {
  id: string;
  title: string | null;
  date: string | null;
  details: string | null;
  rating100: number | null;
  o_counter: number | null;
  organized: boolean;
  resume_time: number | null;
  studio: { name: string } | null;
  performers: { id: string; name: string }[];
  tags: { id: string; name: string }[];
  scene_markers: Marker[];
  files: { basename: string; duration: number; height: number }[];
  paths: { screenshot: string | null };
}

const MARKER = "id title seconds end_seconds primary_tag { name }";

const SUMMARY = `id title date rating100 play_count resume_time
  studio { name } performers { name } files { basename duration height } paths { screenshot }`;

export class StashClient {
  constructor(
    private readonly connection: Connection,
    private readonly transport: Transport,
  ) {}

  async query<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    let response: TransportResponse;
    try {
      response = await this.transport(`${this.connection.url}/graphql`, this.connection.apiKey, {
        query,
        variables,
      });
    } catch {
      throw new StashError("unreachable");
    }
    if (response.status === 401 || response.status === 403) throw new StashError("unauthorized");
    const body = response.body as { data?: T; errors?: { message: string }[] } | null;
    if (body?.errors?.length) throw new StashError("graphql", body.errors[0]!.message);
    if (response.status !== 200 || !body?.data) {
      throw new StashError("http", String(response.status));
    }
    return body.data;
  }

  async version(): Promise<string> {
    const data = await this.query<{ version: { version: string } }>("{ version { version } }");
    return data.version.version;
  }

  private async scenes<T>(
    query: SceneQuery,
    fields: string,
  ): Promise<{ count: number; scenes: T[] }> {
    const data = await this.query<{ findScenes: { count: number; scenes: T[] } }>(
      `query Scenes($filter: FindFilterType, $scene_filter: SceneFilterType) {
        findScenes(filter: $filter, scene_filter: $scene_filter) { count scenes { ${fields} } }
      }`,
      {
        filter: {
          q: query.q ?? "",
          page: query.page ?? 1,
          per_page: query.perPage ?? 40,
          sort: query.sort ?? "date",
          direction: query.direction ?? "DESC",
        },
        scene_filter: query.sceneFilter ?? {},
      },
    );
    return data.findScenes;
  }

  findScenes(query: SceneQuery) {
    return this.scenes<SceneSummary>(query, SUMMARY);
  }

  /** Only what a playlist entry needs, so a thousand of them stay small. */
  findSceneRefs(query: SceneQuery) {
    return this.scenes<SceneRef>(query, "id title files { basename duration }");
  }

  async findEntities(
    kind: EntityKind,
    q: string,
    page: number,
    perPage: number,
  ): Promise<{ count: number; entities: Entity[] }> {
    const { field, type, extra } = ENTITIES[kind];
    const data = await this.query<Record<string, Record<string, unknown>>>(
      `query Entities($filter: FindFilterType) {
        ${field}(filter: $filter) { count ${type}s { id name scene_count ${extra} } }
      }`,
      { filter: { q, page, per_page: perPage, sort: "scenes_count", direction: "DESC" } },
    );
    const result = data[field]!;
    return { count: result.count as number, entities: result[`${type}s`] as Entity[] };
  }

  async savedFilters(): Promise<SavedFilter[]> {
    const data = await this.query<{ findSavedFilters: SavedFilter[] }>(
      `{ findSavedFilters(mode: SCENES) {
          id name find_filter { q sort direction } object_filter
        } }`,
    );
    return data.findSavedFilters;
  }

  /** What is needed just before a scene opens: a fresh signed URL and its current state. */
  async playback(id: string): Promise<Playback> {
    const data = await this.query<{
      findScene: {
        resume_time: number | null;
        rating100: number | null;
        o_counter: number | null;
        organized: boolean;
        files: { duration: number }[];
        paths: { stream: string | null; caption: string | null };
        scene_markers: Marker[];
        captions: { language_code: string; caption_type: string }[] | null;
      } | null;
      configuration: { ui: { trackActivity?: boolean; minimumPlayPercent?: number } };
    }>(
      `query Playback($id: ID!) {
        findScene(id: $id) {
          resume_time rating100 o_counter organized files { duration } paths { stream caption }
          scene_markers { ${MARKER} } captions { language_code caption_type }
        }
        configuration { ui }
      }`,
      { id },
    );
    const scene = data.findScene;
    if (!scene?.paths.stream) throw new StashError("not_found");
    const stream = scene.paths.stream;
    // An unsigned URL from an older server carries the API key itself.
    // Without a key there is nothing to protect, and such a server signs nothing.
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
      captions: (scene.paths.caption ? (scene.captions ?? []) : []).map((caption) => ({
        language: caption.language_code,
        url: `${rebase(this.connection.url, scene.paths.caption!)}?${[
          `lang=${encodeURIComponent(caption.language_code)}`,
          `type=${encodeURIComponent(caption.caption_type)}`,
        ].join("&")}`,
      })),
    };
  }

  async sceneDetail(id: string): Promise<SceneDetail> {
    const data = await this.query<{ findScene: SceneDetail | null }>(
      `query Detail($id: ID!) {
        findScene(id: $id) {
          id title date details rating100 o_counter organized resume_time studio { name }
          performers { id name } tags { id name } scene_markers { ${MARKER} }
          files { basename duration height } paths { screenshot }
        }
      }`,
      { id },
    );
    if (!data.findScene) throw new StashError("not_found");
    return data.findScene;
  }

  async findMarkers(
    q: string,
    page: number,
    perPage: number,
    sort = "created_at",
  ): Promise<{ count: number; markers: SceneMarker[] }> {
    const data = await this.query<{
      findSceneMarkers: { count: number; scene_markers: SceneMarker[] };
    }>(
      `query Markers($filter: FindFilterType) {
        findSceneMarkers(filter: $filter) {
          count
          scene_markers { ${MARKER} screenshot scene { id title files { basename } } }
        }
      }`,
      { filter: { q, page, per_page: perPage, sort, direction: "DESC" } },
    );
    const { count, scene_markers } = data.findSceneMarkers;
    return { count, markers: scene_markers };
  }

  async saveActivity(id: string, resumeTime: number, playDuration: number): Promise<void> {
    await this.query(
      `mutation Activity($id: ID!, $resume: Float, $played: Float) {
        sceneSaveActivity(id: $id, resume_time: $resume, playDuration: $played)
      }`,
      { id, resume: resumeTime, played: playDuration },
    );
  }

  async addPlay(id: string): Promise<void> {
    await this.query("mutation Play($id: ID!) { sceneAddPlay(id: $id) { count } }", { id });
  }

  async setRating(id: string, rating100: number | null): Promise<void> {
    await this.update({ id, rating100 });
  }

  async setOrganized(id: string, organized: boolean): Promise<void> {
    await this.update({ id, organized });
  }

  private async update(input: Record<string, unknown>): Promise<void> {
    await this.query(
      "mutation Update($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }",
      {
        input,
      },
    );
  }

  /** Returns the new count. */
  async changeOCounter(id: string, delta: 1 | -1): Promise<number> {
    const field = delta > 0 ? "sceneAddO" : "sceneDeleteO";
    const data = await this.query<Record<string, { count: number }>>(
      `mutation O($id: ID!) { ${field}(id: $id) { count } }`,
      { id },
    );
    return data[field]!.count;
  }
}
