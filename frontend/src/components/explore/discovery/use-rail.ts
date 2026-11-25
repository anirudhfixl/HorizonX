import { useCallback, useEffect, useRef, useState } from "react";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Edge state and paging for a native horizontal scroller. The browser keeps scrolling, touch and keyboard behaviour. */
export function useRailScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges((prev) => {
      const next = { start: el.scrollLeft <= 2, end: max <= 2 || el.scrollLeft >= max - 2 };
      return prev.start === next.start && prev.end === next.end ? prev : next;
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      ro?.disconnect();
    };
  });

  const page = useCallback((direction: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(240, el.clientWidth * 0.8), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  return { ref, edges, page };
}

/**
 * Slow back-and-forth drift for one scroller (the market tape). It never duplicates content.
 * It pauses on hover, focus, touch and manual scrolling, while the tab is hidden, when the
 * user pauses it, and never runs under prefers-reduced-motion.
 */
export function useAutoDrift(el: HTMLElement | null, userPaused: boolean, speed = 26) {
  useEffect(() => {
    if (!el || userPaused || prefersReducedMotion()) return;

    let raf = 0;
    let last = performance.now();
    let pos = el.scrollLeft;
    let dir: 1 | -1 = 1;
    let holdUntil = 0;
    let hovering = false;
    let focused = false;
    let touching = false;
    let manualUntil = 0;

    const markManual = () => { manualUntil = performance.now() + 4000; };
    const onEnter = () => { hovering = true; };
    const onLeave = () => { hovering = false; };
    const onFocusIn = () => { focused = true; };
    const onFocusOut = () => { focused = false; };
    const onDown = () => { touching = true; markManual(); };
    const onUp = () => { touching = false; markManual(); };
    const onScroll = () => {
      // A scroll position we did not set means the user moved it.
      if (Math.abs(el.scrollLeft - Math.round(pos)) > 2) { pos = el.scrollLeft; markManual(); }
    };

    const tick = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const max = el.scrollWidth - el.clientWidth;
      const idle = !hovering && !focused && !touching && now > manualUntil && now > holdUntil && !document.hidden && max > 4;
      if (idle) {
        pos += dir * (speed * dt) / 1000;
        if (pos >= max) { pos = max; dir = -1; holdUntil = now + 1800; }
        else if (pos <= 0) { pos = 0; dir = 1; holdUntil = now + 1800; }
        el.scrollLeft = Math.round(pos);
      }
      raf = requestAnimationFrame(tick);
    };

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", markManual, { passive: true });
    el.addEventListener("scroll", onScroll, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", markManual);
      el.removeEventListener("scroll", onScroll);
    };
  }, [el, userPaused, speed]);
}
