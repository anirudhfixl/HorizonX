import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { prefersReducedMotion, useRailScroll } from "./use-rail";

interface RailProps {
  label: string;
  className?: string;
  trackClassName?: string;
  /** Advances one card at a time, pausing between steps. */
  autoStep?: boolean;
  /** Smoothly moves in one direction and loops seamlessly. */
  autoLoop?: boolean;
  children: React.ReactNode;
}

/** Horizontal scroll-snap rail: native scrolling and touch, plus previous/next buttons and edge fades. */
export function Rail({ label, className, trackClassName, autoStep = false, autoLoop = false, children }: RailProps) {
  const { ref, edges, page } = useRailScroll<HTMLUListElement>();

  React.useEffect(() => {
    const el = ref.current;
    if (!autoStep || !el) return;

    let timer = 0;
    let paused = false;
    let manualUntil = 0;
    let disposed = false;
    let step = () => {};
    let cycleWidth = 0;

    const measureCycle = () => {
      const items = Array.from(el.children) as HTMLElement[];
      const originalCount = Math.floor(items.length / 2);
      if (!originalCount) return 0;
      const first = items[0];
      const last = items[originalCount - 1];
      const style = window.getComputedStyle(el);
      const gap = Number.parseFloat(style.columnGap || style.gap || "0") || 0;
      const trailingMargin = Number.parseFloat(window.getComputedStyle(last).marginRight || "0") || 0;
      return last.offsetLeft + last.offsetWidth + trailingMargin - first.offsetLeft + gap;
    };

    const normalizeLoopPosition = () => {
      if (!cycleWidth) cycleWidth = measureCycle();
      if (cycleWidth > 0 && el.scrollLeft >= cycleWidth - 2) {
        el.scrollLeft -= cycleWidth;
      } else if (cycleWidth > 0 && el.scrollLeft < 0) {
        el.scrollLeft += cycleWidth;
      }
    };

    const schedule = (delay = 1000) => {
      window.clearTimeout(timer);
      if (!paused && !document.hidden) timer = window.setTimeout(step, delay);
    };

    step = () => {
      if (disposed || paused || document.hidden) {
        schedule(500);
        return;
      }
      cycleWidth = measureCycle();
      const first = el.querySelector<HTMLElement>(":scope > li");
      if (!first || cycleWidth <= 0) return;
      const style = window.getComputedStyle(el);
      const gap = Number.parseFloat(style.columnGap || style.gap || "0") || 0;
      const distance = first.getBoundingClientRect().width + gap;

      // The second copy is visually identical. Crossing into it is normalized
      // back to the first copy with no visible jump, so the rail only moves forward.
      el.scrollTo({
        left: el.scrollLeft + distance,
        behavior: prefersReducedMotion() ? "auto" : "smooth",
      });
      window.setTimeout(() => {
        if (!disposed) normalizeLoopPosition();
      }, 480);
      schedule(1500);
    };

    const pause = () => {
      paused = true;
      window.clearTimeout(timer);
    };
    const resume = () => {
      paused = false;
      schedule(1000);
    };
    const markManual = () => {
      manualUntil = Date.now() + 3500;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        manualUntil = 0;
        normalizeLoopPosition();
        if (!paused) schedule(1000);
      }, 3500);
    };
    const onVisibility = () => {
      if (document.hidden) window.clearTimeout(timer);
      else schedule(1000);
    };
    cycleWidth = measureCycle();
    el.addEventListener("pointerenter", pause);
    el.addEventListener("pointerleave", resume);
    el.addEventListener("focusin", pause);
    el.addEventListener("focusout", resume);
    el.addEventListener("pointerdown", markManual);
    el.addEventListener("wheel", markManual, { passive: true });
    el.addEventListener("touchstart", markManual, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    schedule(1000);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      el.removeEventListener("pointerenter", pause);
      el.removeEventListener("pointerleave", resume);
      el.removeEventListener("focusin", pause);
      el.removeEventListener("focusout", resume);
      el.removeEventListener("pointerdown", markManual);
      el.removeEventListener("wheel", markManual);
      el.removeEventListener("touchstart", markManual);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [autoStep]);

  React.useEffect(() => {
    const el = ref.current;
    if (!autoLoop || !el || prefersReducedMotion()) return;

    let raf = 0;
    let lastTime = 0;
    let position = el.scrollLeft;
    let cycleWidth = 0;
    let hovering = false;
    let focused = false;
    let touching = false;
    let manualUntil = 0;
    let disposed = false;
    const speed = 24; // pixels per second

    const measureCycle = () => {
      const items = Array.from(el.children) as HTMLElement[];
      const originalCount = Math.floor(items.length / 2);
      if (originalCount < 1 || !items[originalCount]) return 0;
      return items[originalCount].offsetLeft - items[0].offsetLeft;
    };

    const pauseForManualInput = () => {
      manualUntil = performance.now() + 2200;
      position = el.scrollLeft;
    };

    const tick = (now: number) => {
      if (disposed) return;
      if (!lastTime) lastTime = now;
      const delta = Math.min(50, now - lastTime);
      lastTime = now;

      if (cycleWidth <= 0) cycleWidth = measureCycle();

      const canMove =
        !hovering &&
        !focused &&
        !touching &&
        !document.hidden &&
        now >= manualUntil &&
        cycleWidth > 0;

      if (canMove) {
        position += (speed * delta) / 1000;
        if (position >= cycleWidth) position -= cycleWidth;
        el.scrollLeft = position;
      } else if (now < manualUntil) {
        position = el.scrollLeft;
      }

      raf = requestAnimationFrame(tick);
    };

    const onEnter = () => { hovering = true; };
    const onLeave = () => { hovering = false; lastTime = 0; };
    const onFocusIn = () => { focused = true; };
    const onFocusOut = () => { focused = false; lastTime = 0; };
    const onDown = () => { touching = true; pauseForManualInput(); };
    const onUp = () => { touching = false; pauseForManualInput(); };
    const onWheel = () => pauseForManualInput();
    const onScroll = () => {
      if (touching || hovering || focused) position = el.scrollLeft;
    };

    cycleWidth = measureCycle();
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => {
      cycleWidth = measureCycle();
      position = el.scrollLeft;
    }) : null;
    resizeObserver?.observe(el);

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onDown, { passive: true });
    el.addEventListener("touchend", onUp, { passive: true });
    el.addEventListener("scroll", onScroll, { passive: true });
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onDown);
      el.removeEventListener("touchend", onUp);
      el.removeEventListener("scroll", onScroll);
    };
  }, [autoLoop]);

  return (
    <div className={cn("xd-rail", !edges.start && "has-prev", !edges.end && "has-next", className)}>
      <ul
        ref={ref}
        className={cn("xd-rail__track", autoLoop && "xd-rail__track--auto-loop", trackClassName)}
        aria-label={label}
        tabIndex={0}
      >
        {children}
        {(autoStep || autoLoop) && React.Children.map(children, (child, index) =>
          React.isValidElement(child)
            ? React.cloneElement(child as React.ReactElement<any>, {
                key: `loop-copy-${index}`,
                "aria-hidden": true,
                inert: true,
              })
            : child
        )}
      </ul>
      {!(edges.start && edges.end) && (
        <div className="xd-rail__nav">
          <button type="button" onClick={() => page(-1)} disabled={edges.start} aria-label={`Scroll ${label} back`}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" onClick={() => page(1)} disabled={edges.end} aria-label={`Scroll ${label} forward`}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

type RevealProps = React.HTMLAttributes<HTMLElement> & { as?: "section" | "div" | "header"; children: React.ReactNode };

/**
 * One-time fade and rise as a block enters the viewport (opacity and transform only, so nothing shifts).
 * Blocks already on screen, browsers without IntersectionObserver and reduced-motion users see them immediately.
 */
export function Reveal({ as: Tag = "div", className, children, ...rest }: RevealProps) {
  const ref = React.useRef<HTMLElement>(null);
  const [state, setState] = React.useState<"idle" | "hidden" | "shown">("idle");

  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || prefersReducedMotion()) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    setState("hidden");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) { setState("shown"); io.disconnect(); }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Tag ref={ref as never} className={cn("xd-reveal", state === "hidden" && "is-pre", state === "shown" && "is-in", className)} {...rest}>
      {children}
    </Tag>
  );
}
