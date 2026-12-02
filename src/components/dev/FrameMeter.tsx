import { useEffect, useRef, useState } from "react";

import { safeSessionStorage } from "@/lib/storage";

const KEY = "unbored:fps";

/**
 * A frame meter for checking smoothness on a real device.
 *
 * Off unless asked for: open any page with `?fps=1` (it stays on for the tab;
 * `?fps=0` turns it off). Each second it shows the frames drawn, how many screen
 * refreshes were missed (the picture stood still: a visible stutter), and the
 * longest gap. Nothing is sent anywhere; it is a readout to screenshot.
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
    let gaps: number[] = [];
    const tick = (now: number) => {
      gaps.push(now - last);
      last = now;
      if (now - windowStart >= 1000) {
        // Dropped refreshes: how many the elapsed time held, at the screen's rate,
        // minus the frames drawn. A late callback followed by an early one still
        // makes every refresh and costs nothing here; a frame that misses one does.
        // The rate is the standard one (120, 90 or 60 Hz) nearest the average gap.
        const elapsed = now - windowStart;
        const average = elapsed / gaps.length;
        const interval = [1000 / 120, 1000 / 90, 1000 / 60].reduce((best, candidate) =>
          Math.abs(candidate - average) < Math.abs(best - average) ? candidate : best,
        );
        const dropped = Math.max(0, Math.round(elapsed / interval) - gaps.length);
        const sorted = [...gaps].sort((x, y) => x - y);
        const worst = Math.round(sorted[sorted.length - 1] ?? 0);
        if (label.current) {
          label.current.textContent = `${gaps.length} fps · ${dropped} dropped · worst ${worst} ms`;
          label.current.dataset["state"] = dropped > 2 ? "bad" : dropped > 0 ? "meh" : "good";
        }
        windowStart = now;
        gaps = [];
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
