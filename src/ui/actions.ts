import type { PlayItem, PlayRequest } from "../core/protocol";
import { sceneTitle, type SceneSummary } from "../core/scene";
import { post } from "./bridge";

export const toPlayItem = (scene: SceneSummary): PlayItem => ({
  id: scene.id,
  title: sceneTitle(scene),
  duration: scene.files[0]?.duration,
});

export const play = (items: PlayItem[], startIndex = 0): void => {
  const request: PlayRequest = { items, startIndex };
  post("play", request);
};
