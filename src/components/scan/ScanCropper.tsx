"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import type { Point, Quad } from "@/lib/utils/imagePreprocess";
import { detectCardCorners } from "@/lib/utils/cardDetect";
import styles from "./ScanCropper.module.css";

interface ScanCropperProps {
  /** Photo at full resolution */
  image: HTMLCanvasElement;
  /** Card corners, in photo pixels */
  corners: Quad;
  onChange: (corners: Quad) => void;
}

/**
 * "move" = drag the whole shape; 0-3 = one corner (top-left, top-right,
 * bottom-right, bottom-left); side0-side3 = one side (top, right, bottom, left)
 */
type Handle = "move" | "0" | "1" | "2" | "3" | "side0" | "side1" | "side2" | "side3";

const MAX_HEIGHT_RATIO = 0.42; // photo uses at most 42% of the screen height, so the buttons stay in view
const CORNER_LABELS = ["Top-left", "Top-right", "Bottom-right", "Bottom-left"];
const SIDE_LABELS = ["Top", "Right", "Bottom", "Left"];
/** Sides shorter than this (screen pixels) get no side handle: no room between the corners */
const MIN_SIDE_FOR_HANDLE = 90;
/** The crop can't be dragged smaller than this (screen pixels) */
const MIN_SIDE = 32;

const scaleQuad = (quad: Quad, factor: number) =>
  quad.map((p) => ({ x: p.x * factor, y: p.y * factor })) as Quad;

const sideLength = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** A shape that can be cropped: big enough, and its sides don't cross */
function isUsable(quad: Quad) {
  return quad.every((p, i) => {
    const next = quad[(i + 1) % 4];
    const after = quad[(i + 2) % 4];
    const turn = (next.x - p.x) * (after.y - next.y) - (next.y - p.y) * (after.x - next.x);
    return turn > 0 && sideLength(p, next) >= MIN_SIDE;
  });
}

/**
 * Crop tool of the edit screen: drag each corner onto the card's real corner
 * (also when it was photographed at an angle), or drag a whole side.
 */
export default function ScanCropper({ image, corners: photoCorners, onChange }: ScanCropperProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [display, setDisplay] = useState({ width: 0, height: 0, scale: 1 });
  /** corners while a finger is dragging, in screen pixels relative to the preview */
  const [dragged, setDragged] = useState<Quad | null>(null);
  const corners = display.width ? (dragged ?? scaleQuad(photoCorners, display.scale)) : null;
  const drag = useRef<{ handle: Handle; startX: number; startY: number; start: Quad } | null>(null);

  // Fit the photo to the available width / height
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const padding = parseFloat(getComputedStyle(wrap).paddingLeft) * 2;
      const maxWidth = wrap.clientWidth - padding;
      const maxHeight = window.innerHeight * MAX_HEIGHT_RATIO;
      const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
      setDisplay({ width: image.width * scale, height: image.height * scale, scale });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [image]);

  // Draw the preview
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !display.width) return;
    canvas.width = Math.round(display.width * window.devicePixelRatio);
    canvas.height = Math.round(display.height * window.devicePixelRatio);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  }, [image, display]);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const handle = (event.target as Element).getAttribute("data-handle") as Handle | null;
    if (!handle || !corners) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { handle, startX: event.clientX, startY: event.clientY, start: corners };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    const clamp = (p: Point): Point => ({
      x: Math.min(display.width, Math.max(0, p.x)),
      y: Math.min(display.height, Math.max(0, p.y)),
    });

    if (current.handle === "move") {
      // keep the whole shape inside the photo
      const xs = current.start.map((p) => p.x);
      const ys = current.start.map((p) => p.y);
      const mx = Math.min(Math.max(dx, -Math.min(...xs)), display.width - Math.max(...xs));
      const my = Math.min(Math.max(dy, -Math.min(...ys)), display.height - Math.max(...ys));
      setDragged(current.start.map((p) => ({ x: p.x + mx, y: p.y + my })) as Quad);
      return;
    }

    const next = [...current.start] as Quad;
    if (current.handle.startsWith("side")) {
      // a side moves straight in or out, so only the part of the drag across it counts
      const first = Number(current.handle.slice(4));
      const second = (first + 1) % 4;
      const a = current.start[first];
      const b = current.start[second];
      const length = sideLength(a, b) || 1;
      const across = { x: (a.y - b.y) / length, y: (b.x - a.x) / length };
      const amount = dx * across.x + dy * across.y;
      for (const index of [first, second]) {
        const p = current.start[index];
        next[index] = clamp({ x: p.x + across.x * amount, y: p.y + across.y * amount });
      }
    } else {
      const index = Number(current.handle);
      next[index] = clamp({ x: current.start[index].x + dx, y: current.start[index].y + dy });
    }
    if (isUsable(next)) setDragged(next);
  }

  function handlePointerUp() {
    drag.current = null;
    if (dragged) onChange(scaleQuad(dragged, 1 / display.scale));
    setDragged(null);
  }

  const points = corners?.map((p) => `${p.x},${p.y}`).join(" ") ?? "";
  // midpoints of opposite edges, for the two guide lines
  const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  return (
    <div className={styles.cropper}>
      <p className={styles.help}>
        Drag each corner onto a corner of the card. Tilted cards are straightened automatically.
      </p>

      <div ref={wrapRef} className={styles.wrap}>
        <div
          className={styles.stage}
          style={{ width: display.width, height: display.height }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <canvas
            ref={previewRef}
            className={styles.preview}
            style={{ width: display.width, height: display.height }}
            aria-label="Photo to crop"
          />

          {corners && (
            <>
              <svg
                className={styles.overlay}
                width={display.width}
                height={display.height}
                viewBox={`0 0 ${display.width} ${display.height}`}
                aria-hidden="true"
              >
                {/* dim everything outside the card */}
                <path
                  className={styles.dim}
                  fillRule="evenodd"
                  d={`M0 0H${display.width}V${display.height}H0Z M${points.replace(/ /g, " L")}Z`}
                />
                <polygon className={styles.shape} points={points} data-handle="move" />
                {[
                  [mid(corners[0], corners[1]), mid(corners[3], corners[2])],
                  [mid(corners[0], corners[3]), mid(corners[1], corners[2])],
                ].map(([a, b], i) => (
                  <line key={i} className={styles.guide} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
                ))}
              </svg>

              {corners.map((p, i) => {
                const next = corners[(i + 1) % 4];
                if (sideLength(p, next) < MIN_SIDE_FOR_HANDLE) return null;
                const middle = mid(p, next);
                const angle = Math.atan2(next.y - p.y, next.x - p.x);
                return (
                  <span
                    key={`side${i}`}
                    data-handle={`side${i}`}
                    className={styles.sideHandle}
                    style={{ left: middle.x, top: middle.y, transform: `rotate(${angle}rad)` }}
                    aria-hidden="true"
                    title={`${SIDE_LABELS[i]} side`}
                  />
                );
              })}

              {corners.map((p, i) => (
                <span
                  key={i}
                  data-handle={String(i)}
                  className={styles.handle}
                  style={{ left: p.x, top: p.y }}
                  aria-hidden="true"
                  title={`${CORNER_LABELS[i]} corner`}
                />
              ))}
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        className={styles.autoDetect}
        onClick={() => onChange(detectCardCorners(image).quad)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
          <path d="m12 8 1.2 2.8L16 12l-2.8 1.2L12 16l-1.2-2.8L8 12l2.8-1.2z" />
        </svg>
        Auto-detect
      </button>
    </div>
  );
}
