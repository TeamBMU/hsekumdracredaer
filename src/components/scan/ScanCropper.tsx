"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { warpQuadToCanvas, type Point, type Quad } from "@/lib/utils/imagePreprocess";
import { detectCardCorners } from "@/lib/utils/cardDetect";
import styles from "./ScanCropper.module.css";

interface ScanCropperProps {
  /** Uploaded photo at full resolution */
  source: HTMLCanvasElement;
  onConfirm: (cropped: HTMLCanvasElement) => void;
  onCancel: () => void;
}

/** "move" = drag the whole shape; 0-3 = one corner (top-left, top-right, bottom-right, bottom-left) */
type Handle = "move" | "0" | "1" | "2" | "3";

const MAX_HEIGHT_RATIO = 0.6; // photo uses at most 60% of the screen height
const CORNER_LABELS = ["Top-left", "Top-right", "Bottom-right", "Bottom-left"];

/** Rotate a canvas 90° clockwise */
function rotate90(source: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = source.height;
  canvas.height = source.width;
  const ctx = canvas.getContext("2d");
  if (!ctx) return source;
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

const scaleQuad = (quad: Quad, factor: number) =>
  quad.map((p) => ({ x: p.x * factor, y: p.y * factor })) as Quad;

/**
 * Crop screen shown after uploading a photo: drag each corner onto the
 * card's real corner (also when it was photographed at an angle) - the card
 * is then cut out and straightened.
 */
export default function ScanCropper({ source, onConfirm, onCancel }: ScanCropperProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState(source);
  const [display, setDisplay] = useState({ width: 0, height: 0, scale: 1 });
  /** card corners in screen pixels, relative to the preview */
  const [corners, setCorners] = useState<Quad | null>(null);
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

  // Draw the preview and place the corners on the detected card
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !display.width) return;
    canvas.width = Math.round(display.width * window.devicePixelRatio);
    canvas.height = Math.round(display.height * window.devicePixelRatio);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    setCorners(scaleQuad(detectCardCorners(image).quad, display.scale));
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
      setCorners(current.start.map((p) => ({ x: p.x + mx, y: p.y + my })) as Quad);
    } else {
      const index = Number(current.handle);
      const next = [...current.start] as Quad;
      next[index] = clamp({ x: current.start[index].x + dx, y: current.start[index].y + dy });
      setCorners(next);
    }
  }

  function handlePointerUp() {
    drag.current = null;
  }

  function handleConfirm() {
    if (!corners) return;
    onConfirm(warpQuadToCanvas(image, scaleQuad(corners, 1 / display.scale)));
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
            aria-label="Uploaded photo"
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

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => setImage((current) => rotate90(current))}
          aria-label="Rotate photo 90 degrees"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
          Rotate
        </button>
        <button type="button" className={styles.primary} onClick={handleConfirm} disabled={!corners}>
          Use this crop
        </button>
      </div>
    </div>
  );
}
