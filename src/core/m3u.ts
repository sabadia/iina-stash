export interface M3uEntry {
  title: string;
  url: string;
  duration?: number | undefined;
}

// A line break in a title would let it add entries of its own.
const oneLine = (text: string): string => text.replace(/[\u0000-\u001f\u2028\u2029]+/g, " ").trim();

export function buildM3u(entries: M3uEntry[]): string {
  const lines = entries.map((entry) => {
    const seconds = entry.duration ? Math.round(entry.duration) : -1;
    return `#EXTINF:${seconds},${oneLine(entry.title)}\n${entry.url}`;
  });
  return `#EXTM3U\n${lines.join("\n")}\n`;
}
