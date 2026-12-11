"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { detectCardCorners } from "@/lib/utils/cardDetect";
import { straightenCard } from "@/lib/utils/cardScanner";
import { cropToCanvas, warpQuadToCanvas, type Point, type Quad } from "@/lib/utils/imagePreprocess";
import {
  PHOTO_FILTERS,
  adjustPhoto,
  applyPhotoFilter,
  finishPhoto,
  measurePhotoLight,
  type PhotoAdjust,
  type PhotoFilter,
  type PhotoLight,
} from "@/lib/utils/photoFilters";
import ScanCropper from "./ScanCropper";
import ScanUploadButton from "./ScanUploadButton";
import styles from "./ScanPhotoEditor.module.css";

interface ScanPhotoEditorProps {
  /** Photo at full resolution */
  source: HTMLCanvasElement;
  from: "camera" | "upload";
  /** `photo` = with filter (to save), `cleanCrop` = same crop without filter (to read the text) */
  onConfirm: (photo: HTMLCanvasElement, cleanCrop: HTMLCanvasElement) => void;
  /** Take the photo again with the camera */
  onRetake: () => void;
  /** Another photo was chosen from the gallery */
  onUpload: (canvas: HTMLCanvasElement) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}

type Tool = "crop" | "filters" | "adjust";

/** The preview is a smaller copy, so filters and sliders react quickly */
const PREVIEW_WIDTH = 1000;
const THUMBNAIL_WIDTH = 200;

const ADJUSTMENTS: { id: keyof PhotoAdjust; label: string }[] = [
  { id: "brightness", label: "Brightness" },
  { id: "contrast", label: "Contrast" },
];

function resize(canvas: HTMLCanvasElement, width: number) {
  return cropToCanvas(
    canvas,
    { x: 0, y: 0, width: canvas.width, height: canvas.height },
    Math.min(width, canvas.width),
  );
}

/** Where the crop starts: on the card that was found in the photo */
function firstCorners(source: HTMLCanvasElement, from: "camera" | "upload"): Quad {
  // Camera photos already show just the card frame: only crop further when the
  // card is clearly found inside it
  if (from === "upload" || straightenCard(source) !== source) return detectCardCorners(source).quad;
  return [
    { x: 0, y: 0 },
    { x: source.width, y: 0 },
    { x: source.width, y: source.height },
    { x: 0, y: source.height },
  ];
}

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

/** The same corners after rotate90 (the old bottom-left corner becomes the top-left one) */
function rotateCorners([tl, tr, br, bl]: Quad, imageHeight: number): Quad {
  const turn = (p: Point): Point => ({ x: imageHeight - p.y, y: p.x });
  return [turn(bl), turn(tl), turn(tr), turn(br)];
}

function FilterThumbnail({ photo, filter, light }: { photo: HTMLCanvasElement; filter: PhotoFilter; light: PhotoLight }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = photo.width;
    canvas.height = photo.height;
    canvas.getContext("2d")?.putImageData(applyPhotoFilter(photo, filter, light), 0, 0);
  }, [photo, filter, light]);
  return <canvas ref={ref} className={styles.filterThumbnail} aria-hidden="true" />;
}

function ToolIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/**
 * Edit screen shown after taking or uploading a photo: crop, rotate, filters,
 * brightness and contrast. Then the card is read.
 */
export default function ScanPhotoEditor({
  source,
  from,
  onConfirm,
  onRetake,
  onUpload,
  onCancel,
  onError,
}: ScanPhotoEditorProps) {
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState(source);
  const [corners, setCorners] = useState<Quad>(() => firstCorners(source, from));
  // Uploads can show anything, so they start with the crop; camera photos are already close
  const [tool, setTool] = useState<Tool | null>(from === "upload" ? "crop" : null);
  const [filter, setFilter] = useState<PhotoFilter>("original");
  const [adjust, setAdjust] = useState<PhotoAdjust>({ brightness: 0, contrast: 0 });
  const [adjusting, setAdjusting] = useState<keyof PhotoAdjust>("brightness");

  // Cutting out the card is slow, so it waits until the crop tool is closed
  const isCropping = tool === "crop";
  const card = useMemo(() => {
    if (isCropping) return null;
    const cropped = warpQuadToCanvas(image, corners);
    return {
      cropped,
      preview: resize(cropped, PREVIEW_WIDTH),
      thumbnail: resize(cropped, THUMBNAIL_WIDTH),
      light: measurePhotoLight(cropped),
    };
  }, [isCropping, image, corners]);

  const filtered = useMemo(() => card && applyPhotoFilter(card.preview, filter, card.light), [card, filter]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !filtered) return;
    canvas.width = filtered.width;
    canvas.height = filtered.height;
    canvas.getContext("2d")?.putImageData(adjustPhoto(filtered, adjust), 0, 0);
  }, [filtered, adjust]);

  const toggleTool = (next: Tool) => setTool((current) => (current === next ? null : next));

  function handleRotate() {
    setCorners(rotateCorners(corners, image.height));
    setImage(rotate90(image));
  }

  function handleConfirm() {
    if (!card) {
      setTool(null); // crop tool open: show the cropped card first
      return;
    }
    onConfirm(finishPhoto(card.cropped, filter, adjust, card.light), card.cropped);
  }

  const toolClass = (name: Tool) => `${styles.toolButton} ${tool === name ? styles.toolButtonActive : ""}`;
  const retakeContent = (
    <>
      <ToolIcon>
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <path d="M9 12.5a3.2 3.2 0 0 1 5.6-1.6M15 13.5a3.2 3.2 0 0 1-5.6 1.6M14.8 9v2h-2M9.2 17v-2h2" />
      </ToolIcon>
      Retake
    </>
  );

  return (
    <div className={styles.editor}>
      {isCropping ? (
        <ScanCropper image={image} corners={corners} onChange={setCorners} />
      ) : (
        <div className={styles.previewStage}>
          <canvas ref={previewRef} className={styles.previewPhoto} role="img" aria-label="Card photo" />
        </div>
      )}

      {tool === "filters" && card && (
        <div className={styles.filterStrip} role="group" aria-label="Filters">
          {PHOTO_FILTERS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={`${styles.filterButton} ${filter === id ? styles.filterButtonActive : ""}`}
              onClick={() => setFilter(id)}
              aria-pressed={filter === id}
            >
              <FilterThumbnail photo={card.thumbnail} filter={id} light={card.light} />
              {label}
            </button>
          ))}
        </div>
      )}

      {tool === "adjust" && (
        <div className={styles.adjustPanel}>
          <div className={styles.adjustTabs}>
            {ADJUSTMENTS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={`${styles.adjustTab} ${adjusting === id ? styles.adjustTabActive : ""}`}
                onClick={() => setAdjusting(id)}
                aria-pressed={adjusting === id}
              >
                {label}
              </button>
            ))}
          </div>
          <label className={styles.adjustLabel}>
            <span>{ADJUSTMENTS.find(({ id }) => id === adjusting)?.label}</span>
            <output className={styles.adjustValue}>{adjust[adjusting]}</output>
            <input
              type="range"
              className={styles.adjustSlider}
              min={-100}
              max={100}
              value={adjust[adjusting]}
              onChange={(event) => setAdjust({ ...adjust, [adjusting]: Number(event.target.value) })}
            />
          </label>
        </div>
      )}

      <div className={styles.toolbar} role="toolbar" aria-label="Photo tools">
        {from === "camera" ? (
          <button type="button" className={styles.toolButton} onClick={onRetake}>
            {retakeContent}
          </button>
        ) : (
          <ScanUploadButton className={styles.toolButton} onImage={onUpload} onError={onError}>
            {retakeContent}
          </ScanUploadButton>
        )}
        <button type="button" className={toolClass("crop")} onClick={() => toggleTool("crop")} aria-pressed={isCropping}>
          <ToolIcon>
            <path d="M6 2v14a2 2 0 0 0 2 2h14" />
            <path d="M2 6h14a2 2 0 0 1 2 2v14" />
          </ToolIcon>
          Crop
        </button>
        <button type="button" className={styles.toolButton} onClick={handleRotate} aria-label="Rotate photo 90 degrees">
          <ToolIcon>
            <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
            <path d="M21 3v5h-5" />
          </ToolIcon>
          Rotate
        </button>
        <button type="button" className={toolClass("filters")} onClick={() => toggleTool("filters")} aria-pressed={tool === "filters"}>
          <ToolIcon>
            <circle cx="9" cy="12" r="6.5" />
            <circle cx="15" cy="12" r="6.5" />
          </ToolIcon>
          Filters
        </button>
        <button type="button" className={toolClass("adjust")} onClick={() => toggleTool("adjust")} aria-pressed={tool === "adjust"}>
          <ToolIcon>
            <circle cx="12" cy="12" r="5" />
            <path d="M12 7a5 5 0 0 1 0 10z" fill="currentColor" />
            <path d="M12 2v1.5M12 20.5V22M2 12h1.5M20.5 12H22M4.9 4.9 6 6M18 18l1.1 1.1M4.9 19.1 6 18M18 6l1.1-1.1" />
          </ToolIcon>
          Adjust
        </button>
      </div>

      <div className={styles.editorActions}>
        <button type="button" className={styles.cancelButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={styles.confirmButton} onClick={handleConfirm}>
          {isCropping ? "Apply crop" : "Use photo"}
        </button>
      </div>
    </div>
  );
}
