"use client";

import { useEffect, useState, useTransition } from "react";
import { deleteCardForever, getDeletedCards, restoreCard } from "@/app/actions/manageCard";
import { formatDate } from "@/lib/utils/formatDate";
import type { Card, DeletedCardsResult, SaveCardResult } from "@/types/card";
import styles from "./DeletedCards.module.css";

interface DeletedCardsProps {
  /** The active cards: when they change (a card was deleted), this list reloads */
  cards: Card[];
}

function timeLeft(days: number) {
  if (days === 0) return "Deletes forever today";
  return `Deletes forever in ${days} ${days === 1 ? "day" : "days"}`;
}

/** "Deleted cards" button + list: restore a card or erase it for good */
export default function DeletedCards({ cards }: DeletedCardsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [result, setResult] = useState<DeletedCardsResult | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  /** Card showing "are you sure?" */
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isWorking, startWorking] = useTransition();

  // Loaded only when opened, so deleted people's names aren't sent on every visit
  useEffect(() => {
    if (!isOpen) return;
    let ignore = false;
    getDeletedCards()
      .catch((): DeletedCardsResult => ({
        ok: false,
        message: "Deleted cards could not be loaded. Check your internet connection, or refresh the page and log in again.",
      }))
      .then((next) => {
        if (!ignore) setResult(next);
      });
    return () => {
      ignore = true;
    };
  }, [isOpen, cards, reloadCount]);

  function run(action: (id: string) => Promise<SaveCardResult>, id: string) {
    setError(null);
    startWorking(async () => {
      try {
        const answer = await action(id);
        if (!answer.ok) setError(answer.message);
      } catch {
        setError("That did not work. Check your internet connection, or refresh the page and log in again.");
      }
      setConfirmId(null);
      setReloadCount((count) => count + 1);
    });
  }

  return (
    <div className={styles.deletedCards}>
      <button
        type="button"
        className={styles.deletedCardsToggle}
        aria-expanded={isOpen}
        onClick={() => {
          setIsOpen((value) => !value);
          setConfirmId(null);
          setError(null);
        }}
      >
        {isOpen ? "Hide deleted cards" : "Deleted cards"}
      </button>

      {isOpen && (
        <div className={styles.deletedCardsPanel}>
          {error && (
            <p className={styles.deletedCardsError} role="alert">
              {error}
            </p>
          )}

          {!result ? (
            <p className={styles.deletedCardsMessage}>Loading…</p>
          ) : !result.ok ? (
            <p className={styles.deletedCardsError} role="alert">
              {result.message}
            </p>
          ) : result.cards.length === 0 ? (
            <p className={styles.deletedCardsMessage}>No deleted cards</p>
          ) : (
            <ul className={styles.deletedCardsList}>
              {result.cards.map((card) => (
                <li key={card.id} className={styles.deletedCardRow}>
                  <div className={styles.deletedCardText}>
                    <p className={styles.deletedCardName}>{card.name}</p>
                    {card.company && <p className={styles.deletedCardCompany}>{card.company}</p>}
                    <p className={styles.deletedCardDates}>
                      Deleted {formatDate(card.deletedAt)} · {timeLeft(card.daysLeft)}
                    </p>
                  </div>

                  {confirmId === card.id ? (
                    <div className={styles.deletedCardActions}>
                      <p className={styles.deletedCardConfirmText} role="alert">
                        Are you sure? This can&apos;t be undone.
                      </p>
                      <button
                        type="button"
                        className={styles.deletedCardPlainButton}
                        onClick={() => setConfirmId(null)}
                        disabled={isWorking}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className={styles.deletedCardDangerButton}
                        onClick={() => run(deleteCardForever, card.id)}
                        disabled={isWorking}
                      >
                        {isWorking ? "Deleting…" : "Yes, delete forever"}
                      </button>
                    </div>
                  ) : (
                    <div className={styles.deletedCardActions}>
                      <button
                        type="button"
                        className={styles.deletedCardPlainButton}
                        onClick={() => run(restoreCard, card.id)}
                        disabled={isWorking}
                        aria-label={`Restore ${card.name}`}
                      >
                        Restore
                      </button>
                      <button
                        type="button"
                        className={styles.deletedCardDangerButton}
                        onClick={() => setConfirmId(card.id)}
                        disabled={isWorking}
                        aria-label={`Delete ${card.name} forever`}
                      >
                        Delete forever
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
