"use client";

import type { ReactNode, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "~/lib/utils";

export type SheetSnap = "peek" | "expanded";

/** Share of the viewport's height the sheet covers at each snap point. */
const SNAP_FRACTION: Record<SheetSnap, number> = { peek: 0.4, expanded: 0.85 };
/** Dragged below this share of the peek height, the sheet closes. */
const CLOSE_RATIO = 0.6;
/** px/ms: a flick this fast moves one snap point in its direction. */
const FLICK_VELOCITY = 0.5;
/** px of pointer travel before a press on the handle counts as a drag. */
const DRAG_SLOP = 4;

function subscribeResize(cb: () => void) {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
}

/** The window's inner height; 0 on the server. */
export function useViewportHeight() {
  return useSyncExternalStore(
    subscribeResize,
    () => window.innerHeight,
    () => 0,
  );
}

/** The sheet's height in px at `snap` for a viewport `viewportHeight` tall. */
export function sheetHeightFor(snap: SheetSnap, viewportHeight: number) {
  return Math.round(viewportHeight * SNAP_FRACTION[snap]);
}

type Drag = {
  pointerId: number;
  startY: number;
  startHeight: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
};

/**
 * The phone's selection sheet: fixed to the bottom of the viewport, with a
 * peek and an expanded snap point. Drag or press the handle to move between
 * them; drag it down past the peek to close. Escape is handled by the
 * explorer, which clears the selection and so unmounts the sheet. Focus moves
 * into the sheet on open and back to where it was on close.
 */
export function MapBottomSheet({
  label,
  snap,
  onSnapChange,
  onClose,
  viewportHeight,
  reducedMotion,
  children,
  className,
}: {
  /** Accessible name, e.g. the selected shop's name. */
  label: string;
  snap: SheetSnap;
  onSnapChange: (snap: SheetSnap) => void;
  onClose: () => void;
  viewportHeight: number;
  reducedMotion: boolean;
  children: ReactNode;
  className?: string;
}) {
  const sheetRef = useRef<HTMLElement>(null);
  const dragRef = useRef<Drag | null>(null);
  /** A drag ends with a click on the handle; that click mustn't toggle. */
  const suppressClickRef = useRef(false);
  const [dragHeight, setDragHeight] = useState<number | null>(null);

  const peek = sheetHeightFor("peek", viewportHeight);
  const expanded = sheetHeightFor("expanded", viewportHeight);
  const height = dragHeight ?? (snap === "peek" ? peek : expanded);

  useEffect(() => {
    const previous = document.activeElement;
    // Content may already have taken focus (the online panel's heading).
    if (!sheetRef.current?.contains(previous)) {
      sheetRef.current?.focus({ preventScroll: true });
    }
    return () => {
      // Only when focus went down with the sheet, not if it moved on.
      const active = document.activeElement;
      if (
        (!active || active === document.body) &&
        previous instanceof HTMLElement &&
        previous.isConnected
      ) {
        previous.focus({ preventScroll: true });
      }
    };
  }, []);

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: height,
      lastY: e.clientY,
      lastTime: e.timeStamp,
      velocity: 0,
      moved: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    if (!drag.moved && Math.abs(e.clientY - drag.startY) < DRAG_SLOP) return;
    drag.moved = true;
    const dt = e.timeStamp - drag.lastTime;
    // Positive is upward, the direction the sheet grows.
    if (dt > 0) drag.velocity = (drag.lastY - e.clientY) / dt;
    drag.lastY = e.clientY;
    drag.lastTime = e.timeStamp;
    const next = drag.startHeight + (drag.startY - e.clientY);
    setDragHeight(Math.max(0, Math.min(next, viewportHeight * 0.95)));
  };

  const endDrag = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (!drag.moved) return;
    suppressClickRef.current = true;
    const current = dragHeight ?? drag.startHeight;
    setDragHeight(null);
    // A pause before letting go is a placement, not a flick.
    const velocity = e.timeStamp - drag.lastTime > 100 ? 0 : drag.velocity;
    if (velocity > FLICK_VELOCITY) {
      onSnapChange("expanded");
    } else if (velocity < -FLICK_VELOCITY) {
      if (snap === "expanded" && current > peek * CLOSE_RATIO) {
        onSnapChange("peek");
      } else onClose();
    } else if (current < peek * CLOSE_RATIO) {
      onClose();
    } else {
      onSnapChange(
        Math.abs(current - peek) <= Math.abs(current - expanded)
          ? "peek"
          : "expanded",
      );
    }
  };

  const dragging = dragHeight !== null;

  return (
    <section
      ref={sheetRef}
      tabIndex={-1}
      aria-label={label}
      className={cn(
        "bg-card text-card-foreground fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-xl border-t shadow-[0_-4px_16px_rgb(0_0_0/0.12)] outline-none",
        !reducedMotion && "animate-in slide-in-from-bottom duration-300",
        !reducedMotion &&
          !dragging &&
          "transition-[height] duration-300 ease-out",
        className,
      )}
      style={{ height }}
    >
      <button
        type="button"
        aria-label={snap === "peek" ? "Show more details" : "Show less"}
        aria-expanded={snap === "expanded"}
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false;
            return;
          }
          onSnapChange(snap === "peek" ? "expanded" : "peek");
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="flex h-11 w-full shrink-0 cursor-grab touch-none items-center justify-center rounded-t-xl active:cursor-grabbing"
      >
        <span
          aria-hidden
          className="bg-muted-foreground h-1.5 w-10 rounded-full"
        />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        {children}
      </div>
    </section>
  );
}
