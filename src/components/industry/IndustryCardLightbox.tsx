"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { IconClose } from "@/components/common/CommonIcons";
import styles from "./IndustryCardLightbox.module.css";

interface LightboxImage {
  label: string;
  src: string;
}

interface IndustryCardLightboxProps {
  images: LightboxImage[];
  startIndex: number;
  name: string;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const DOUBLE_TAP_SCALE = 2.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Full-screen card photo with zoom:
 * pinch / double-tap on phones, mouse wheel / double-click / buttons on desktop,
 * drag to move around when zoomed.
 */
export default function IndustryCardLightbox({ images, startIndex, name, onClose }: IndustryCardLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(startIndex);
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });

  // gesture tracking (refs: no re-render per pointer move)
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ startDistance: 0, startScale: 1, lastTapTime: 0, moved: false });

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  /** Keep the zoomed photo from being dragged completely off screen */
  function bounded(scale: number, x: number, y: number) {
    const stage = stageRef.current;
    if (!stage || scale <= 1) return { scale: Math.max(scale, MIN_SCALE), x: 0, y: 0 };
    const maxX = ((scale - 1) * stage.clientWidth) / 2;
    const maxY = ((scale - 1) * stage.clientHeight) / 2;
    return { scale, x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  }

  function zoomTo(scale: number) {
    setView((v) => bounded(clamp(scale, MIN_SCALE, MAX_SCALE), v.x, v.y));
  }

  function showSide(next: number) {
    setIndex(next);
    setView({ scale: 1, x: 0, y: 0 });
  }

  function distance() {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current.moved = false;
    if (pointers.current.size === 2) {
      gesture.current.startDistance = distance();
      gesture.current.startScale = view.scale;
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, current);

    if (pointers.current.size === 2) {
      // pinch
      gesture.current.moved = true;
      const scale = clamp(
        (distance() / gesture.current.startDistance) * gesture.current.startScale,
        MIN_SCALE,
        MAX_SCALE,
      );
      setView((v) => bounded(scale, v.x, v.y));
    } else if (pointers.current.size === 1 && view.scale > 1) {
      // drag
      const dx = current.x - previous.x;
      const dy = current.y - previous.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) gesture.current.moved = true;
      setView((v) => bounded(v.scale, v.x + dx, v.y + dy));
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size > 0 || gesture.current.moved) return;

    // double tap / double click toggles zoom
    const now = Date.now();
    if (now - gesture.current.lastTapTime < 300) {
      zoomTo(view.scale > 1 ? 1 : DOUBLE_TAP_SCALE);
      gesture.current.lastTapTime = 0;
    } else {
      gesture.current.lastTapTime = now;
    }
  }

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    zoomTo(view.scale * Math.exp(-event.deltaY * 0.002));
  }

  const image = images[index];

  return (
    <dialog
      ref={dialogRef}
      className={styles.lightbox}
      aria-label={`${image.label} of ${name}'s business card`}
      onClose={(event) => {
        // Ignore a late "close" from dev-mode's mount -> unmount -> mount check:
        // by the time it arrives the viewer has been opened again.
        if (event.currentTarget.open) return;
        onClose();
      }}
    >
      <div className={styles.topBar}>
        <p className={styles.title}>
          {name} · {image.label}
        </p>
        <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close full screen">
          <IconClose />
        </button>
      </div>

      <div
        ref={stageRef}
        className={styles.stage}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        <div
          className={styles.zoomLayer}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          <Image
            key={image.src}
            src={image.src}
            alt={`${image.label} of ${name}'s business card`}
            fill
            sizes="100vw"
            className={styles.image}
            unoptimized /* full resolution for zooming */
            draggable={false}
          />
        </div>
      </div>

      <div className={styles.bottomBar}>
        {images.length > 1 && (
          <div className={styles.sides}>
            {images.map((side, sideIndex) => (
              <button
                key={side.label}
                type="button"
                className={`${styles.sideButton} ${sideIndex === index ? styles.sideOn : ""}`}
                aria-pressed={sideIndex === index}
                onClick={() => showSide(sideIndex)}
              >
                {side.label}
              </button>
            ))}
          </div>
        )}

        <div className={styles.zoomControls}>
          <button type="button" className={styles.iconButton} onClick={() => zoomTo(view.scale / 1.5)} aria-label="Zoom out" disabled={view.scale <= MIN_SCALE}>
            −
          </button>
          <span className={styles.zoomValue}>{Math.round(view.scale * 100)}%</span>
          <button type="button" className={styles.iconButton} onClick={() => zoomTo(view.scale * 1.5)} aria-label="Zoom in" disabled={view.scale >= MAX_SCALE}>
            +
          </button>
        </div>

        <p className={styles.hint}>Pinch or double-tap to zoom</p>
      </div>
    </dialog>
  );
}
