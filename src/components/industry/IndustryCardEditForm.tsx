"use client";

import { useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { updateCard } from "@/app/actions/manageCard";
import { INDUSTRIES } from "@/constants/industries";
import type { Card, CardDetails, CardDraftField } from "@/types/card";
import styles from "./IndustryCardEditForm.module.css";

interface IndustryCardEditFormProps {
  card: Card;
  onSaved: (details: CardDetails) => void;
  onCancel: () => void;
}

const FIELDS: { key: CardDraftField; label: string; type?: string; inputMode?: "email" | "url"; multiline?: boolean }[] = [
  { key: "name", label: "Name" },
  { key: "designation", label: "Designation" },
  { key: "company", label: "Company" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "email", label: "Email", inputMode: "email" },
  { key: "website", label: "Website", inputMode: "url" },
  { key: "address", label: "Address", multiline: true },
  { key: "city", label: "City" },
  { key: "notes", label: "Notes", multiline: true },
];

/** Fields that must be filled (same as the scan form) */
const REQUIRED_FIELDS: ReadonlySet<CardDraftField> = new Set(["company", "phone"]);

/** The "Edit" view inside the card popup */
export default function IndustryCardEditForm({ card, onSaved, onCancel }: IndustryCardEditFormProps) {
  const [details, setDetails] = useState<CardDetails>({
    name: card.name,
    designation: card.designation,
    company: card.company,
    phone: card.phone,
    email: card.email,
    website: card.website,
    address: card.address,
    city: card.city,
    industrySlug: card.industrySlug,
    notes: card.notes,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  function update(key: keyof CardDetails) {
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = event.target.value;
      setDetails((current) => ({ ...current, [key]: value }));
    };
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    setError(null);

    startSaving(async () => {
      try {
        const result = await updateCard(card.id, details);
        if (result.ok) onSaved(details);
        else setError(result.message);
      } catch {
        // "new tab": refreshing the page would lose the changes
        setError(
          "The changes could not be saved. Check your internet connection. If you are logged out, log in again in a new tab, then press Save.",
        );
      }
    });
  }

  return (
    <form className={styles.cardEditForm} onSubmit={handleSubmit}>
      <div className={styles.cardEditField}>
        <label htmlFor="card-edit-industry" className={styles.cardEditLabel}>
          Industry
        </label>
        <select
          id="card-edit-industry"
          className={styles.cardEditInput}
          value={details.industrySlug}
          onChange={update("industrySlug")}
        >
          {INDUSTRIES.map((industry) => (
            <option key={industry.slug} value={industry.slug}>
              {industry.name}
            </option>
          ))}
        </select>
      </div>

      {FIELDS.map(({ key, label, type, inputMode, multiline }) => {
        const id = `card-edit-${key}`;
        return (
          <div key={key} className={styles.cardEditField}>
            <label htmlFor={id} className={styles.cardEditLabel}>
              {label}
              {REQUIRED_FIELDS.has(key) && <span className={styles.cardEditRequiredMark}>*</span>}
            </label>
            {multiline ? (
              <textarea
                id={id}
                className={`${styles.cardEditInput} ${styles.cardEditTextarea}`}
                rows={2}
                value={details[key] ?? ""}
                onChange={update(key)}
              />
            ) : (
              <input
                id={id}
                className={styles.cardEditInput}
                type={type ?? "text"}
                inputMode={inputMode}
                autoComplete="off"
                required={REQUIRED_FIELDS.has(key)}
                value={details[key] ?? ""}
                onChange={update(key)}
              />
            )}
          </div>
        );
      })}

      {error && (
        <p className={styles.cardEditError} role="alert">
          {error}
        </p>
      )}

      <div className={styles.cardEditButtons}>
        <button type="button" className={styles.cardEditCancelButton} onClick={onCancel} disabled={isSaving}>
          Cancel
        </button>
        <button type="submit" className={styles.cardEditSaveButton} disabled={isSaving}>
          {isSaving ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
