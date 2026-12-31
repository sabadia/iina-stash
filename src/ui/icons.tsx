const PATHS = {
  play: "M8 5v14l11-7z",
  playOne: "M6 5v14l9-7zM16 5h2v14h-2z",
  queue: "M3 6h12v2H3zm0 5h12v2H3zm0 5h8v2H3zm15-5h-2v3h-3v2h3v3h2v-3h3v-2h-3z",
  info: "M11 10h2v8h-2zm0-4h2v2h-2zM12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16",
};

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
