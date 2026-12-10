"use client";

import Image from "next/image";
import type { ChangeEvent, FormEvent } from "react";
import { CARD_FIELDS } from "@/constants/cardFields";
import type { CardDraft, CardFieldNotes } from "@/types/card";
import styles from "./ScanReviewForm.module.css";

interface ScanReviewFormProps {
  draft: CardDraft;
  frontImageUrl: string;
  backImageUrl: string | null;
  /** fields the scanner was unsure about, with the reason */
  fieldNotes: CardFieldNotes;
  /** warning about the photo itself (blurry, dark, glare) */
  photoNote: string | null;
  isSaving: boolean;
  /** why the last save failed */
  saveError: string | null;
  onChange: (draft: CardDraft) => void;
  onAddBack: () => void;
  onRescan: () => void;
  onSave: () => void;
}

export default function ScanReviewForm({
  draft,
  frontImageUrl,
  backImageUrl,
  fieldNotes,
  photoNote,
  isSaving,
  saveError,
  onChange,
  onAddBack,
  onRescan,
  onSave,
}: ScanReviewFormProps) {
  function update(key: keyof CardDraft) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const value = event.target.value;
      onChange({ ...draft, [key]: value || null });
    };
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isSaving) onSave();
  }

  return (
    <form className={styles.review} onSubmit={handleSubmit}>
      {/* ---------- Card images ---------- */}
      <div className={styles.images}>
        <figure className={styles.imageBox}>
          <Image
            src={frontImageUrl}
            alt="Front of the scanned card"
            fill
            sizes="(min-width: 768px) 360px, 90vw"
            className={styles.image}
            unoptimized
          />
          <figcaption className={styles.imageLabel}>Front</figcaption>
        </figure>

        {backImageUrl ? (
          <figure className={styles.imageBox}>
            <Image
              src={backImageUrl}
              alt="Back of the scanned card"
              fill
              sizes="(min-width: 768px) 360px, 90vw"
              className={styles.image}
              unoptimized
            />
            <figcaption className={styles.imageLabel}>Back</figcaption>
          </figure>
        ) : (
          <button type="button" className={styles.addBack} onClick={onAddBack}>
            <span className={styles.addBackIcon} aria-hidden="true">+</span>
            Add back side
          </button>
        )}
      </div>

      {photoNote && (
        <p className={styles.photoNote} role="alert">
          {photoNote}
        </p>
      )}

      <p className={styles.checkNote}>
        Details were read automatically. Please check them before saving
        {Object.keys(fieldNotes).length > 0 && " - fields marked “Check” were hard to read or guessed"}.
      </p>

      {/* ---------- Text fields ---------- */}
      <div className={styles.grid}>
        {CARD_FIELDS.map(({ key, label, type, inputMode, required }) => {
          const id = `scan-${key}`;
          const value = draft[key] ?? "";
          const note = fieldNotes[key];
          const noteId = note ? `${id}-note` : undefined;
          const inputClass = `${styles.input} ${note ? styles.inputCheck : ""}`;
          return (
            <div key={key} className={styles.field}>
              <label htmlFor={id} className={styles.label}>
                {label}
                {required && <span className={styles.required}>*</span>}
                {note && <span className={styles.checkBadge}>Check</span>}
              </label>
              <input
                id={id}
                className={inputClass}
                type={type ?? "text"}
                inputMode={inputMode}
                autoCapitalize={inputMode ? "none" : undefined}
                value={value}
                autoComplete="off"
                required={required}
                aria-describedby={noteId}
                onChange={update(key)}
              />
              {note && (
                <p id={noteId} className={styles.fieldNote}>
                  {note}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* ---------- Raw text (for checking OCR) ---------- */}
      {draft.rawText && (
        <details className={styles.raw}>
          <summary>Show text read from card</summary>
          <pre>{draft.rawText}</pre>
        </details>
      )}

      {saveError && (
        <p className={styles.photoNote} role="alert">
          {saveError}
        </p>
      )}

      {/* ---------- Actions ---------- */}
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={onRescan} disabled={isSaving}>
          Scan again
        </button>
        <button type="submit" className={styles.primary} disabled={isSaving}>
          {isSaving ? "Saving…" : "Save card"}
        </button>
      </div>
    </form>
  );
}
