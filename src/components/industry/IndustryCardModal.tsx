"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { deleteCard } from "@/app/actions/manageCard";
import IndustryCardEditForm from "./IndustryCardEditForm";
import IndustryCardImages from "./IndustryCardImages";
import IndustryCardLightbox from "./IndustryCardLightbox";
import { formatDateTime } from "@/lib/utils/formatDate";
import {
  IconCalendar,
  IconClose,
  IconGlobe,
  IconMail,
  IconPhone,
  IconWhatsApp,
} from "@/components/common/CommonIcons";
import { cardTitle } from "@/lib/utils/cardDisplay";
import { DELETED_CARD_DAYS, type Card } from "@/types/card";
import styles from "./IndustryCardModal.module.css";

interface IndustryCardModalProps {
  card: Card;
  onClose: () => void;
}

function withProtocol(url: string) {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/** Full details of one card in a popup (native <dialog>: Esc closes, focus is trapped) */
export default function IndustryCardModal({ card, onClose }: IndustryCardModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleting] = useTransition();
  const hasPhoto = Boolean(card.images?.front);
  const lightboxImages = [
    { label: "Front", src: card.images?.front ?? null },
    { label: "Back", src: card.images?.back ?? null },
  ].filter((image): image is { label: string; src: string } => Boolean(image.src));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    // stop the page behind from scrolling
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      if (dialog.open) dialog.close();
    };
  }, []);

  const title = cardTitle(card);
  const phones = (card.phone ?? "").split(",").map((p) => p.trim()).filter(Boolean);
  const firstPhone = phones[0]?.replace(/[^\d+]/g, "");
  const whatsappNumber = firstPhone?.replace(/\D/g, "");

  const details: { icon: ReactNode; label: string; value: ReactNode }[] = [];
  phones.forEach((phone, index) =>
    details.push({
      icon: <IconPhone />,
      label: phones.length > 1 ? `Phone ${index + 1}` : "Phone",
      value: <a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a>,
    }),
  );
  if (card.email)
    details.push({ icon: <IconMail />, label: "Email", value: <a href={`mailto:${card.email}`}>{card.email}</a> });
  if (card.website)
    details.push({
      icon: <IconGlobe />,
      label: "Website",
      value: (
        <a href={withProtocol(card.website)} target="_blank" rel="noopener noreferrer">
          {card.website}
        </a>
      ),
    });
  details.push({
    icon: <IconCalendar />,
    label: "Added",
    value: <time dateTime={card.createdAt}>{formatDateTime(card.createdAt)}</time>,
  });

  function handleDelete() {
    setDeleteError(null);
    startDeleting(async () => {
      try {
        const result = await deleteCard(card.id);
        if (result.ok) onClose();
        else setDeleteError(result.message);
      } catch {
        setDeleteError("The card could not be deleted. Check your internet connection, or refresh the page and log in again.");
      }
    });
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={`card-title-${card.id}`}
      onClose={(event) => {
        // Ignore the full-screen viewer closing (React passes its event up here)
        if (event.target !== event.currentTarget) return;
        // Ignore a late "close" from dev-mode's mount -> unmount -> mount check:
        // by the time it arrives the popup has been opened again.
        if (event.currentTarget.open) return;
        onClose();
      }}
      onCancel={(event) => {
        // Esc must not throw away an edit
        if (isEditing && event.target === event.currentTarget) event.preventDefault();
      }}
      onClick={(event) => {
        // click on the dark backdrop closes (but must not throw away an edit)
        if (event.target === event.currentTarget && !isEditing) onClose();
      }}
    >
      <div className={styles.sheet}>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <IconClose />
        </button>

        {/* Real card photo(s); the digital card is the fallback when there is no photo */}
        {hasPhoto && card.images ? (
          <>
            <IndustryCardImages images={card.images} name={title} onOpen={setLightboxIndex} />
            <div className={styles.heading}>
              <h3 id={`card-title-${card.id}`} className={styles.headingName}>
                {title}
              </h3>
            </div>
          </>
        ) : (
          <div className={styles.visual}>
            <span className={styles.visualBars} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <h3 id={`card-title-${card.id}`} className={styles.name}>
              {title}
            </h3>
          </div>
        )}

        {isEditing ? (
          <IndustryCardEditForm
            card={card}
            onCancel={() => setIsEditing(false)}
            onSaved={() => setIsEditing(false)}
          />
        ) : (
          <>
            {/* Quick actions */}
            <div className={styles.actions}>
              {firstPhone && (
                <a className={styles.action} href={`tel:${firstPhone}`}>
                  <IconPhone />
                  Call
                </a>
              )}
              {whatsappNumber && (
                <a
                  className={styles.action}
                  href={`https://wa.me/${whatsappNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <IconWhatsApp />
                  WhatsApp
                </a>
              )}
              {card.email && (
                <a className={styles.action} href={`mailto:${card.email}`}>
                  <IconMail />
                  Email
                </a>
              )}
            </div>

            {/* All details */}
            <dl className={styles.details}>
              {details.map((detail) => (
                <div key={detail.label} className={styles.detail}>
                  <dt className={styles.detailLabel}>
                    {detail.icon}
                    <span>{detail.label}</span>
                  </dt>
                  <dd className={styles.detailValue}>{detail.value}</dd>
                </div>
              ))}
            </dl>

            {/* Edit / Delete */}
            <div className={styles.cardManageButtons}>
              {deleteError && (
                <p className={styles.cardManageError} role="alert">
                  {deleteError}
                </p>
              )}
              {isConfirmingDelete ? (
                <>
                  <p className={styles.cardManageConfirmText} role="alert">
                    Delete this card? You can restore it for {DELETED_CARD_DAYS} days.
                  </p>
                  <button
                    type="button"
                    className={styles.cardPlainButton}
                    onClick={() => setIsConfirmingDelete(false)}
                    disabled={isDeleting}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={styles.cardDangerButton}
                    onClick={handleDelete}
                    disabled={isDeleting}
                  >
                    {isDeleting ? "Deleting…" : "Yes, delete"}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={styles.cardPlainButton} onClick={() => setIsEditing(true)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={styles.cardDangerButton}
                    onClick={() => {
                      setDeleteError(null);
                      setIsConfirmingDelete(true);
                    }}
                  >
                    Delete
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {lightboxIndex !== null && lightboxImages.length > 0 && (
        <IndustryCardLightbox
          images={lightboxImages}
          startIndex={Math.min(lightboxIndex, lightboxImages.length - 1)}
          name={title}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </dialog>
  );
}
