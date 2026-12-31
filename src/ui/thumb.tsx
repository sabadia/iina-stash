import { useEffect, useRef, useState } from "preact/hooks";
import type { Connection } from "../core/stash";
import { rebase } from "../core/urls";

/** Images need the ApiKey header, so they are fetched when they scroll into view. */
export function Thumb({ connection, src }: { connection: Connection; src: string | null }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    const load = async () => {
      if (!src) return;
      const response = await fetch(rebase(connection.url, src), {
        headers: { ApiKey: connection.apiKey },
      });
      if (!response.ok) return;
      const blob = await response.blob();
      if (cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setImage(objectUrl);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      load().catch(() => undefined);
    });
    observer.observe(frame.current!);
    return () => {
      cancelled = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setImage("");
    };
  }, [connection, src]);

  return (
    <span class="thumb" ref={frame}>
      {image && <img src={image} alt="" />}
    </span>
  );
}
