"use client";

import Image from "next/image";
import type { ChangeEvent, FormEvent } from "react";
import { INDUSTRIES } from "@/constants/industries";
import type { CardDraft, CardDraftField, CardFieldNotes } from "@/types/card";
import styles from "./ScanReviewForm.module.css";

interface ScanReviewFormProps {
  draft: CardDraft;
  suggestedIndustrySlug: string;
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

const FIELDS: {
  key: CardDraftField;
  label: string;
  type?: string;
  inputMode?: "email" | "url";
  multiline?: boolean;
  autoComplete?: string;
}[] = [
  { key: "name", label: "Name", autoComplete: "off" },
  { key: "designation", label: "Designation" },
  { key: "company", label: "Company" },
  { key: "phone", label: "Phone", type: "tel" },
  // Plain text boxes (with the email / web keyboard on phones): the strict "url" and "email"
  // types would block saving "www.abc.com" or a slightly misread address
  { key: "email", label: "Email", inputMode: "email" },
  { key: "website", label: "Website", inputMode: "url" },
  { key: "address", label: "Address", multiline: true },
  { key: "city", label: "City" },
  { key: "notes", label: "Notes", multiline: true },
];

/** Fields that must be filled before a card can be saved */
const REQUIRED_FIELDS: ReadonlySet<CardDraftField> = new Set(["company", "phone"]);

export default function ScanReviewForm({
  draft,
  suggestedIndustrySlug,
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
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = event.target.value;
      onChange({ ...draft, [key]: key === "industrySlug" ? value : value || null });
    };
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isSaving) onSave();
  }

  const suggestedName =
    INDUSTRIES.find((industry) => industry.slug === suggestedIndustrySlug)?.name ?? "Other";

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

      {/* ---------- Industry ---------- */}
      <div className={styles.field}>
        <label htmlFor="scan-industry" className={styles.label}>
          Industry
          {draft.industrySlug === suggestedIndustrySlug && (
            <span className={styles.badge}>Auto-suggested</span>
          )}
        </label>
        <select
          id="scan-industry"
          className={styles.input}
          value={draft.industrySlug}
          onChange={update("industrySlug")}
        >
          {INDUSTRIES.map((industry) => (
            <option key={industry.slug} value={industry.slug}>
              {industry.name}
            </option>
          ))}
        </select>
        {draft.industrySlug !== suggestedIndustrySlug && (
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => onChange({ ...draft, industrySlug: suggestedIndustrySlug })}
          >
            Use suggestion: {suggestedName}
          </button>
        )}
      </div>

      {/* ---------- Text fields ---------- */}
      <div className={styles.grid}>
        {FIELDS.map(({ key, label, type, inputMode, multiline, autoComplete }) => {
          const id = `scan-${key}`;
          const value = draft[key] ?? "";
          const note = fieldNotes[key];
          const noteId = note ? `${id}-note` : undefined;
          const inputClass = `${styles.input} ${note ? styles.inputCheck : ""}`;
          const required = REQUIRED_FIELDS.has(key);
          return (
            <div key={key} className={`${styles.field} ${multiline ? styles.fieldWide : ""}`}>
              <label htmlFor={id} className={styles.label}>
                {label}
                {required && <span className={styles.required}>*</span>}
                {note && <span className={styles.checkBadge}>Check</span>}
              </label>
              {multiline ? (
                <textarea
                  id={id}
                  className={`${inputClass} ${styles.textarea}`}
                  value={value}
                  rows={key === "notes" ? 2 : 3}
                  aria-describedby={noteId}
                  onChange={update(key)}
                />
              ) : (
                <input
                  id={id}
                  className={inputClass}
                  type={type ?? "text"}
                  inputMode={inputMode}
                  autoCapitalize={inputMode ? "none" : undefined}
                  value={value}
                  autoComplete={autoComplete}
                  required={required}
                  aria-describedby={noteId}
                  onChange={update(key)}
                />
              )}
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
