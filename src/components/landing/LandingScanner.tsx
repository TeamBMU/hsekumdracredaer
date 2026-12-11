"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { saveCard } from "@/app/actions/saveCard";
import ScanCamera from "@/components/scan/ScanCamera";
import ScanReviewForm from "@/components/scan/ScanReviewForm";
import ScanUploadButton from "@/components/scan/ScanUploadButton";
import ScanPhotoEditor from "@/components/scan/ScanPhotoEditor";
import { canvasToBlob, cropToCanvas } from "@/lib/utils/imagePreprocess";
import { photoWarning } from "@/lib/utils/imageQuality";
import { warmUpOcr } from "@/lib/utils/ocrReader";
import { scanCardBack, scanCardFront } from "@/lib/utils/cardScanner";
import { cardTitle } from "@/lib/utils/cardDisplay";
import type { CardDraft, CardDraftField, CardFieldNotes } from "@/types/card";
import styles from "./LandingScanner.module.css";

type Step = "start" | "camera" | "edit" | "processing" | "review";
type Side = "front" | "back";

interface CapturedImage {
  blob: Blob;
  url: string;
}

/** A new photo, open on the edit screen */
interface PhotoToEdit {
  /** new for every photo, so the edit screen starts fresh */
  id: number;
  canvas: HTMLCanvasElement;
  from: "camera" | "upload";
}

/** Longest side of the photos sent to the server */
const UPLOAD_MAX_SIDE = 1600;
/** Per photo, so that front + back + details stay under 1 MB */
const MAX_UPLOAD_BYTES = 400_000;

/**
 * Smaller copy of a photo for saving. The server refuses requests over 1 MB
 * (Next.js limit), and small photos also save faster on mobile data.
 */
async function shrinkForUpload(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, UPLOAD_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = cropToCanvas(
    bitmap,
    { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
    bitmap.width * scale,
  );
  bitmap.close();

  // iPhones can't make WebP here, so they send JPEG; the server converts it to WebP
  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let smallest: Blob | null = null;
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    const webp = await encode("image/webp", quality);
    const photo = webp?.type === "image/webp" ? webp : await encode("image/jpeg", quality);
    if (photo && (!smallest || photo.size < smallest.size)) smallest = photo;
    if (smallest && smallest.size <= MAX_UPLOAD_BYTES) break;
  }
  if (!smallest) throw new Error("Could not encode image.");
  return smallest;
}

export default function LandingScanner() {
  const [step, setStep] = useState<Step>("start");
  const [side, setSide] = useState<Side>("front");
  const [progress, setProgress] = useState({ percent: 0, label: "" });
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<CardDraft | null>(null);
  const [suggestedIndustry, setSuggestedIndustry] = useState("other");
  const [fieldNotes, setFieldNotes] = useState<CardFieldNotes>({});
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [front, setFront] = useState<CapturedImage | null>(null);
  const [back, setBack] = useState<CapturedImage | null>(null);
  /** Photo on the edit screen (crop, filters…) */
  const [photoToEdit, setPhotoToEdit] = useState<PhotoToEdit | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Name (or company) on the card that was just saved, for the "saved" message */
  const [savedName, setSavedName] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const sectionRef = useRef<HTMLElement>(null);

  // Keep latest image URLs so they can be released on unmount
  const urlsRef = useRef<string[]>([]);
  useEffect(() => () => urlsRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  function releaseImages() {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current = [];
    setFront(null);
    setBack(null);
  }

  function openCamera(nextSide: Side) {
    setSide(nextSide);
    setError(null);
    setSavedName(null);
    setStep("camera");
    warmUpOcr();
  }

  /** New photo (camera or gallery): show the edit screen first */
  function openEditor(canvas: HTMLCanvasElement, photoSide: Side, from: PhotoToEdit["from"]) {
    warmUpOcr();
    setSide(photoSide);
    setError(null);
    setSavedName(null);
    setPhotoToEdit({ id: Date.now(), canvas, from });
    setStep("edit");
  }

  function reset() {
    releaseImages();
    setDraft(null);
    setFieldNotes({});
    setPhotoNote(null);
    setError(null);
    setSaveError(null);
    setStep("start");
  }

  function handleSave() {
    if (!draft || !front) return;
    setSaveError(null);

    startSaving(async () => {
      try {
        const formData = new FormData();
        formData.append("details", JSON.stringify(draft));
        formData.append("front", await shrinkForUpload(front.blob), "front");
        if (back) formData.append("back", await shrinkForUpload(back.blob), "back");

        const result = await saveCard(formData);
        if (!result.ok) {
          setSaveError(result.message);
          return;
        }
        reset();
        setSavedName(cardTitle(draft));
        // The form is long: bring the "saved" message into view
        sectionRef.current?.scrollIntoView({ block: "start" });
      } catch {
        // "new tab": refreshing the page would lose the scan
        setSaveError(
          "The card could not be saved. Check your internet connection. If you are logged out, log in again in a new tab, then press Save card.",
        );
      }
    });
  }

  /**
   * Read the card and open the review form.
   * `photo` is saved (with the chosen filter); the text is read from
   * `cleanCrop`, the same crop without filter, so a filter can't spoil it.
   */
  async function handleImage(photo: HTMLCanvasElement, cleanCrop: HTMLCanvasElement, imageSide: Side) {
    setStep("processing");
    setProgress({ percent: 0, label: "" });
    setError(null);

    try {
      const blob = await canvasToBlob(photo);
      const image = { blob, url: URL.createObjectURL(blob) };
      urlsRef.current.push(image.url);
      const warning = photoWarning(cleanCrop);
      const onProgress = (percent: number, label: string) => setProgress({ percent, label });

      let foundText: boolean;
      if (imageSide === "front" || !draft) {
        const result = await scanCardFront(cleanCrop, onProgress);
        setFront(image);
        setDraft(result.draft);
        setFieldNotes(result.notes);
        setSuggestedIndustry(result.draft.industrySlug);
        setPhotoNote(warning);
        foundText = Boolean(result.draft.rawText);
      } else {
        const result = await scanCardBack(cleanCrop, draft, onProgress);
        setBack(image);
        setDraft(result.draft);
        setFieldNotes((current) => ({ ...current, ...result.notes }));
        if (warning) setPhotoNote(`Back side: ${warning}`);
        foundText = Boolean(result.text.trim());
      }

      if (!foundText) {
        setError("No text was found. Fill in the details manually, or scan again in better light.");
      }
      setStep("review");
    } catch (cause) {
      console.error("Card scan failed:", cause);
      setError("Could not read the card. Check your internet connection (needed the first time) and try again.");
      setStep(draft ? "review" : "start");
    }
  }

  /** The user changed a field: it no longer needs the "please check" highlight */
  function handleDraftChange(next: CardDraft) {
    if (draft) {
      const changed = (Object.keys(next) as (keyof CardDraft)[]).filter((key) => next[key] !== draft[key]);
      if (changed.some((key) => key in fieldNotes)) {
        setFieldNotes((current) => {
          const copy = { ...current };
          changed.forEach((key) => delete copy[key as CardDraftField]);
          return copy;
        });
      }
    }
    setDraft(next);
  }

  return (
    <section ref={sectionRef} id="scan" className={styles.scanner} aria-labelledby="landing-scanner-title">
      <div className={styles.inner}>
        <header className={styles.header}>
          <p className={styles.kicker}>Step 1</p>
          <h2 id="landing-scanner-title" className={styles.title}>
            {step === "review"
              ? "Check the details"
              : step === "edit"
                ? "Edit the photo"
                : "Scan a business card"}
          </h2>
          {step === "start" && (
            <p className={styles.lead}>
              Point your camera at a card. We&apos;ll read the name, phone, email and
              address for you and suggest the industry.
            </p>
          )}
        </header>

        {step === "start" && savedName && (
          <p className={styles.lead} role="status">
            ✓ Card saved: {savedName}
          </p>
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        <div className={styles.panel}>
          {step === "start" && (
            <div className={styles.start}>
              <div className={styles.illustration} aria-hidden="true">
                <span className={styles.cardShape}>
                  <span />
                  <span />
                  <span />
                </span>
              </div>

              <button type="button" className={styles.primary} onClick={() => openCamera("front")}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
                Open Camera
              </button>

              <ScanUploadButton
                className={styles.secondary}
                onImage={(canvas) => openEditor(canvas, "front", "upload")}
                onError={setError}
              >
                Upload a photo instead
              </ScanUploadButton>
            </div>
          )}

          {step === "camera" && (
            <ScanCamera
              side={side}
              onCapture={(canvas) => openEditor(canvas, side, "camera")}
              onUpload={(canvas) => openEditor(canvas, side, "upload")}
              onCancel={() => setStep(draft ? "review" : "start")}
              onError={setError}
            />
          )}

          {step === "edit" && photoToEdit && (
            <ScanPhotoEditor
              key={photoToEdit.id}
              source={photoToEdit.canvas}
              from={photoToEdit.from}
              onConfirm={(photo, cleanCrop) => {
                setPhotoToEdit(null);
                handleImage(photo, cleanCrop, side);
              }}
              onRetake={() => openCamera(side)}
              onUpload={(canvas) => openEditor(canvas, side, "upload")}
              onError={setError}
              onCancel={() => {
                setPhotoToEdit(null);
                setStep(draft ? "review" : "start");
              }}
            />
          )}

          {step === "processing" && (
            <div className={styles.processing} role="status" aria-live="polite">
              <div className={styles.spinner} aria-hidden="true" />
              <p className={styles.processingTitle}>Reading the {side} of the card…</p>
              <div className={styles.progressTrack}>
                <div className={styles.progressBar} style={{ width: `${Math.max(progress.percent, 5)}%` }} />
              </div>
              <p className={styles.processingHint}>
                {progress.percent === 0
                  ? "Preparing the scanner (first time can take a few seconds)"
                  : `${progress.label} · ${progress.percent}%`}
              </p>
            </div>
          )}

          {step === "review" && draft && front && (
            <ScanReviewForm
              draft={draft}
              suggestedIndustrySlug={suggestedIndustry}
              frontImageUrl={front.url}
              backImageUrl={back?.url ?? null}
              fieldNotes={fieldNotes}
              photoNote={photoNote}
              isSaving={isSaving}
              saveError={saveError}
              onChange={handleDraftChange}
              onAddBack={() => openCamera("back")}
              onRescan={() => {
                reset();
                openCamera("front");
              }}
              onSave={handleSave}
            />
          )}
        </div>
      </div>
    </section>
  );
}
