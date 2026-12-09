"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useCamera } from "@/hooks/useCamera";
import { cropToCanvas, guideRectToVideoCrop } from "@/lib/utils/imagePreprocess";
import { checkQuality, MIN_SHARPNESS } from "@/lib/utils/imageQuality";
import { frameDifference, type GrayImage } from "@/lib/utils/ocrImageFilters";
import ScanUploadButton from "./ScanUploadButton";
import styles from "./ScanCamera.module.css";

interface ScanCameraProps {
  side: "front" | "back";
  /** Photo taken with the camera (already cropped to the frame) */
  onCapture: (canvas: HTMLCanvasElement) => void;
  /** Photo chosen from the gallery (goes to the crop screen) */
  onUpload: (canvas: HTMLCanvasElement) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

type Hint = "fit" | "steady" | "dark" | "glare" | "good";

/** How often the live photo check runs */
const CHECK_INTERVAL_MS = 250;
/** Good checks in a row before auto-capture (~0.75 s of holding still) */
const GOOD_STREAK_TO_CAPTURE = 3;
/** Average brightness change between checks that still counts as "held still" */
const MAX_MOVEMENT = 6;
/** Give the camera time to expose and focus before auto-capture may fire */
const WARM_UP_MS = 1200;

/* ---------- "Auto capture" on/off, remembered on this device ---------- */
const AUTO_KEY = "scan-auto-capture";
const autoListeners = new Set<() => void>();
function subscribeAuto(listener: () => void) {
  autoListeners.add(listener);
  return () => autoListeners.delete(listener);
}
const getAuto = () => localStorage.getItem(AUTO_KEY) !== "off";
function setAuto(on: boolean) {
  localStorage.setItem(AUTO_KEY, on ? "on" : "off");
  autoListeners.forEach((listener) => listener());
}

export default function ScanCamera({ side, onCapture, onUpload, onCancel, onError }: ScanCameraProps) {
  const { videoRef, status, errorMessage, start, stop, torchSupported, torchOn, toggleTorch } = useCamera();
  const viewfinderRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const autoCapture = useSyncExternalStore(subscribeAuto, getAuto, () => true);
  const [hint, setHint] = useState<Hint>("fit");
  const [streak, setStreak] = useState(0);

  // Open the camera as soon as this screen appears
  useEffect(() => {
    start();
  }, [start]);

  /** Region of the video frame inside the on-screen card guide */
  const guideCrop = useCallback(() => {
    const video = videoRef.current;
    const viewfinder = viewfinderRef.current;
    const guide = guideRef.current;
    if (!video || !viewfinder || !guide || !video.videoWidth) return null;
    return guideRectToVideoCrop(video, viewfinder.getBoundingClientRect(), guide.getBoundingClientRect());
  }, [videoRef]);

  const handleCapture = useCallback(() => {
    const video = videoRef.current;
    const crop = guideCrop();
    if (!video || !crop) return;
    // a little margin around the guide, so card edges are never cut
    const marginX = crop.width * 0.04;
    const marginY = crop.height * 0.04;
    const x = Math.max(0, crop.x - marginX);
    const y = Math.max(0, crop.y - marginY);
    const canvas = cropToCanvas(video, {
      x,
      y,
      width: Math.min(video.videoWidth - x, crop.width + marginX * 2),
      height: Math.min(video.videoHeight - y, crop.height + marginY * 2),
    });
    stop();
    onCapture(canvas);
  }, [guideCrop, onCapture, stop, videoRef]);

  // Live photo check: hints for the user, and auto-capture when everything is good
  const isReady = status === "ready";
  useEffect(() => {
    if (!isReady) return;
    const readyAt = performance.now();
    let previous: GrayImage | null = null;
    let goodStreak = 0;
    let peakSharpness = 0;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const crop = guideCrop();
      if (!video || !crop) return;
      const report = checkQuality(video, crop);
      const movement = previous ? frameDifference(previous, report.gray) : 255;
      previous = report.gray;
      // remember the best focus seen recently (slowly forgotten)
      peakSharpness = Math.max(report.sharpness, peakSharpness * 0.97);

      let next: Hint;
      if (report.issue === "dark") next = "dark";
      else if (report.issue === "glare") next = "glare";
      else if (movement > MAX_MOVEMENT || report.issue === "blurry") next = "steady";
      // sharp enough, and close to the best focus this camera reached
      else if (report.sharpness >= Math.max(MIN_SHARPNESS * 2, peakSharpness * 0.6)) next = "good";
      else next = "steady";

      goodStreak = next === "good" ? goodStreak + 1 : 0;
      setHint(next);
      setStreak(Math.min(goodStreak, GOOD_STREAK_TO_CAPTURE));

      if (getAuto() && goodStreak >= GOOD_STREAK_TO_CAPTURE && performance.now() - readyAt > WARM_UP_MS) {
        window.clearInterval(timer);
        handleCapture();
      }
    }, CHECK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isReady, guideCrop, handleCapture, videoRef]);

  function handleUpload(canvas: HTMLCanvasElement) {
    stop();
    onUpload(canvas);
  }

  const hasProblem = status === "denied" || status === "unavailable" || status === "error";
  const hintText: Record<Hint, string> = {
    fit: `Fit the ${side} of the card inside the frame`,
    steady: "Hold steady…",
    dark: torchSupported ? "Too dark - turn on the flash or move to more light" : "Too dark - move to more light",
    glare: "Glare on the card - tilt it slightly",
    good: autoCapture ? "Looks good - hold still…" : "Looks good - tap the button",
  };

  return (
    <div className={styles.camera}>
      <div ref={viewfinderRef} className={styles.viewfinder}>
        <video ref={videoRef} className={styles.video} playsInline muted autoPlay />

        <div className={styles.overlay} aria-hidden="true">
          <div ref={guideRef} className={`${styles.guide} ${isReady && hint === "good" ? styles.guideGood : ""}`}>
            <span className={`${styles.corner} ${styles.cornerTl}`} />
            <span className={`${styles.corner} ${styles.cornerTr}`} />
            <span className={`${styles.corner} ${styles.cornerBl}`} />
            <span className={`${styles.corner} ${styles.cornerBr}`} />
            {isReady && <span className={styles.scanLine} />}
          </div>
        </div>

        {isReady && (
          <div className={styles.topBar}>
            {torchSupported ? (
              <button
                type="button"
                className={`${styles.chip} ${torchOn ? styles.chipOn : ""}`}
                onClick={toggleTorch}
                aria-pressed={torchOn}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
                </svg>
                Flash
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className={`${styles.chip} ${autoCapture ? styles.chipOn : ""}`}
              onClick={() => setAuto(!autoCapture)}
              aria-pressed={autoCapture}
            >
              Auto {autoCapture ? "on" : "off"}
            </button>
          </div>
        )}

        <p className={`${styles.hint} ${hint === "good" ? styles.hintGood : ""}`} role="status" aria-live="polite">
          {status === "starting" && "Starting camera…"}
          {isReady && hintText[hint]}
        </p>

        {hasProblem && (
          <div className={styles.problem} role="alert">
            <p>{errorMessage}</p>
            {status !== "unavailable" && (
              <button type="button" className={styles.retry} onClick={start}>
                Try again
              </button>
            )}
          </div>
        )}
      </div>

      <div className={styles.controls}>
        <button type="button" className={styles.secondary} onClick={() => { stop(); onCancel(); }}>
          Cancel
        </button>

        <button
          type="button"
          className={styles.shutter}
          onClick={handleCapture}
          disabled={!isReady}
          aria-label={`Capture ${side} of card`}
          style={{ "--capture-progress": autoCapture ? streak / GOOD_STREAK_TO_CAPTURE : 0 } as CSSProperties}
        >
          <span className={styles.shutterInner} />
        </button>

        <ScanUploadButton className={styles.secondary} onImage={handleUpload} onError={onError}>
          Upload
        </ScanUploadButton>
      </div>
    </div>
  );
}
