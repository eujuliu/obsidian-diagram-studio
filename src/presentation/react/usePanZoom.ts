import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

interface Transform {
  x: number;
  y: number;
  k: number;
}
interface Size {
  width: number;
  height: number;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;
const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

export interface PanZoomApi {
  zoomBy(factor: number): void;
  zoomTo(k: number): void;
  fit(): void;
}

/**
 * Mouse: drag to pan, wheel to zoom at the cursor, double-click to fit.
 * Touch: one finger pans, two fingers pinch-zoom and pan (pointer events).
 * Native listeners are used so wheel can be non-passive; a ResizeObserver
 * re-fits when the pane becomes visible (e.g. the mobile toggle).
 */
export function usePanZoom(
  viewportRef: RefObject<HTMLDivElement>,
  contentRef: RefObject<HTMLDivElement>,
  size: Size | null,
  fitKey: string,
): { zoom: number; api: PanZoomApi } {
  const transform = useRef<Transform>({ x: 0, y: 0, k: 1 });
  const sizeRef = useRef<Size | null>(size);
  sizeRef.current = size;
  const interacted = useRef(false);
  const [zoom, setZoom] = useState(1);

  const apply = useCallback(() => {
    const t = transform.current;
    const el = contentRef.current;
    if (el) el.style.transform = `translate(${t.x}px, ${t.y}px) scale(${t.k})`;
    setZoom(t.k);
  }, [contentRef]);

  const fit = useCallback(() => {
    const vp = viewportRef.current;
    const s = sizeRef.current;
    if (!vp || !s || s.width <= 0 || s.height <= 0) return;
    const rect = vp.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const k = clamp(
      Math.min(rect.width / s.width, rect.height / s.height) * 0.92,
      MIN_ZOOM,
      MAX_ZOOM,
    );
    transform.current = {
      k,
      x: (rect.width - s.width * k) / 2,
      y: (rect.height - s.height * k) / 2,
    };
    interacted.current = false;
    apply();
  }, [viewportRef, apply]);

  const zoomAt = useCallback(
    (anchor: { x: number; y: number }, factor: number) => {
      const t = transform.current;
      const k = clamp(t.k * factor, MIN_ZOOM, MAX_ZOOM);
      if (k === t.k) return;
      const ratio = k / t.k;
      transform.current = {
        k,
        x: anchor.x - (anchor.x - t.x) * ratio,
        y: anchor.y - (anchor.y - t.y) * ratio,
      };
      interacted.current = true;
      apply();
    },
    [apply],
  );

  useEffect(() => {
    interacted.current = false;
  }, [fitKey]);

  useEffect(() => {
    if (!interacted.current) fit();
    else apply();
  }, [size?.width, size?.height, fitKey, fit, apply]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const pointers = new Map<number, { x: number; y: number }>();

    const local = (e: PointerEvent | WheelEvent | MouseEvent) => {
      const r = vp.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const fromZoombar = (e: Event) =>
      (e.target as HTMLElement).closest(".dgs-zoombar") !== null;

    const onPointerDown = (e: PointerEvent) => {
      if (fromZoombar(e)) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      vp.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      vp.classList.add("is-panning");
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const now = local(e);
      if (pointers.size === 1) {
        const t = transform.current;
        transform.current = {
          ...t,
          x: t.x + now.x - prev.x,
          y: t.y + now.y - prev.y,
        };
        pointers.set(e.pointerId, now);
        interacted.current = true;
        apply();
      } else if (pointers.size === 2) {
        const ids = Array.from(pointers.keys());
        const a = pointers.get(ids[0] ?? -1);
        const b = pointers.get(ids[1] ?? -1);
        if (!a || !b) return;
        const other = e.pointerId === ids[0] ? b : a;
        const prevMid = {
          x: (prev.x + other.x) / 2,
          y: (prev.y + other.y) / 2,
        };
        const prevDist = Math.max(
          1,
          Math.hypot(prev.x - other.x, prev.y - other.y),
        );
        pointers.set(e.pointerId, now);
        const mid = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
        const dist = Math.max(1, Math.hypot(now.x - other.x, now.y - other.y));
        const t = transform.current;
        const k = clamp(t.k * (dist / prevDist), MIN_ZOOM, MAX_ZOOM);
        const ratio = k / t.k;
        transform.current = {
          k,
          x: mid.x - (prevMid.x - t.x) * ratio,
          y: mid.y - (prevMid.y - t.y) * ratio,
        };
        interacted.current = true;
        apply();
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) vp.classList.remove("is-panning");
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(local(e), Math.exp(-e.deltaY * 0.002));
    };

    const onDblClick = (e: MouseEvent) => {
      if (!fromZoombar(e)) fit();
    };

    const observer = new ResizeObserver(() => {
      if (!interacted.current) fit();
    });
    observer.observe(vp);

    vp.addEventListener("pointerdown", onPointerDown);
    vp.addEventListener("pointermove", onPointerMove);
    vp.addEventListener("pointerup", onPointerEnd);
    vp.addEventListener("pointercancel", onPointerEnd);
    vp.addEventListener("wheel", onWheel, { passive: false });
    vp.addEventListener("dblclick", onDblClick);
    return () => {
      observer.disconnect();
      vp.removeEventListener("pointerdown", onPointerDown);
      vp.removeEventListener("pointermove", onPointerMove);
      vp.removeEventListener("pointerup", onPointerEnd);
      vp.removeEventListener("pointercancel", onPointerEnd);
      vp.removeEventListener("wheel", onWheel);
      vp.removeEventListener("dblclick", onDblClick);
    };
  }, [viewportRef, apply, zoomAt, fit]);

  const api = useMemo<PanZoomApi>(
    () => ({
      zoomBy(factor) {
        const vp = viewportRef.current;
        if (!vp) return;
        const r = vp.getBoundingClientRect();
        zoomAt({ x: r.width / 2, y: r.height / 2 }, factor);
      },
      zoomTo(k) {
        const vp = viewportRef.current;
        if (!vp) return;
        const r = vp.getBoundingClientRect();
        zoomAt({ x: r.width / 2, y: r.height / 2 }, k / transform.current.k);
      },
      fit,
    }),
    [viewportRef, zoomAt, fit],
  );

  return { zoom, api };
}
