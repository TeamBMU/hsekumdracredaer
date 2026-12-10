"use client";

import { useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { updateCard } from "@/app/actions/manageCard";
import { CARD_FIELDS } from "@/constants/cardFields";
import type { Card, CardDetails } from "@/types/card";
import styles from "./IndustryCardEditForm.module.css";

interface IndustryCardEditFormProps {
  card: Card;
  onSaved: () => void;
  onCancel: () => void;
}

/** The "Edit" view inside the card popup */
export default function IndustryCardEditForm({ card, onSaved, onCancel }: IndustryCardEditFormProps) {
  // Older cards may hold details that are no longer shown (name, address...): they are kept as they are
  const [details, setDetails] = useState<CardDetails>({
    name: card.name,
    designation: card.designation,
    company: card.company,
    phone: card.phone,
    email: card.email,
    website: card.website,
    address: card.address,
    city: card.city,
    notes: card.notes,
  });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  function update(key: keyof CardDetails) {
    return (event: ChangeEvent<HTMLInputElement>) => {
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
        if (result.ok) onSaved();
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
      {CARD_FIELDS.map(({ key, label, type, inputMode, required }) => {
        const id = `card-edit-${key}`;
        return (
          <div key={key} className={styles.cardEditField}>
            <label htmlFor={id} className={styles.cardEditLabel}>
              {label}
              {required && <span className={styles.cardEditRequiredMark}>*</span>}
            </label>
            <input
              id={id}
              className={styles.cardEditInput}
              type={type ?? "text"}
              inputMode={inputMode}
              autoComplete="off"
              required={required}
              value={details[key] ?? ""}
              onChange={update(key)}
            />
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
