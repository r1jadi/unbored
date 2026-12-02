import { useEffect, useRef, useState } from "react";

import { safeSessionStorage } from "@/lib/storage";

const KEY = "unbored:fps";

/**
 * A frame meter for checking smoothness on a real device.
 *
 * Off unless asked for: open any page with `?fps=1` (it stays on for the tab;
 * `?fps=0` turns it off). It shows the frames drawn in the last second, the
 * slowest frame, and how many frames took over 25 ms — a visible stutter on any
 * screen. Nothing is sent anywhere; it is a readout to screenshot.
 */
export function FrameMeter() {
  const [on, setOn] = useState(false);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    try {
      const asked = new URLSearchParams(location.search).get("fps");
      if (asked === "1") safeSessionStorage()?.setItem(KEY, "1");
      if (asked === "0") safeSessionStorage()?.removeItem(KEY);
      setOn(safeSessionStorage()?.getItem(KEY) === "1");
    } catch {
      setOn(false);
    }
  }, []);

  useEffect(() => {
    if (!on) return;
    let frame = 0;
    let last = performance.now();
    let windowStart = last;
    let count = 0;
    let worst = 0;
    let slow = 0;
    const tick = (now: number) => {
      const gap = now - last;
      last = now;
      count += 1;
      worst = Math.max(worst, gap);
      if (gap > 25) slow += 1;
      if (now - windowStart >= 1000) {
        if (label.current) {
          label.current.textContent = `${count} fps · worst ${Math.round(worst)} ms · ${slow} slow`;
          label.current.dataset["state"] = slow > 2 ? "bad" : slow > 0 ? "meh" : "good";
        }
        windowStart = now;
        count = 0;
        worst = 0;
        slow = 0;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [on]);

  if (!on) return null;
  return (
    <span
      ref={label}
      aria-hidden
      data-state="good"
      className="pointer-events-none fixed top-[calc(var(--safe-top)+4rem)] left-2 z-[100] rounded-full bg-black/80 px-2 py-0.5 font-mono text-[10px] whitespace-nowrap text-white tabular data-[state=bad]:text-red-400 data-[state=meh]:text-yellow-300"
    >
      …
    </span>
  );
}
