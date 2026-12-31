export interface SceneSummary {
  id: string;
  title: string | null;
  date: string | null;
  rating100: number | null;
  play_count: number | null;
  resume_time: number | null;
  studio: { name: string } | null;
  performers: { name: string }[];
  files: { basename: string; duration: number; height: number }[];
  paths: { screenshot: string | null };
}

export function sceneTitle(scene: {
  id: string;
  title: string | null;
  files: { basename: string }[];
}): string {
  const name = scene.files[0]?.basename.replace(/\.[^.]+$/, "");
  return scene.title?.trim() || name || `Scene ${scene.id}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
