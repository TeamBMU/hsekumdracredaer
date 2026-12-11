import Image from "next/image";
import { formatDate } from "@/lib/utils/formatDate";
import { IconCalendar, IconPhone } from "@/components/common/CommonIcons";
import { cardTitle } from "@/lib/utils/cardDisplay";
import type { Card } from "@/types/card";
import styles from "./IndustryCardItem.module.css";

interface IndustryCardItemProps {
  card: Card;
  onSelect: (card: Card) => void;
}

/** "Skyline Realty" -> "SR" */
function cardInitials(name: string) {
  const words = name
    .split(/\s+/)
    .filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** One card as a tile: photo on top, details below (2 per row on phones) */
export default function IndustryCardItem({ card, onSelect }: IndustryCardItemProps) {
  const firstPhone = card.phone?.split(",")[0].trim();
  const title = cardTitle(card);

  return (
    <article className={styles.item}>
      <button
        type="button"
        className={styles.main}
        onClick={() => onSelect(card)}
        aria-label={`Open card of ${title}`}
      >
        <span className={styles.photo}>
          {card.images?.frontThumb ? (
            <Image
              src={card.images.frontThumb}
              alt=""
              fill
              sizes="(min-width: 1024px) 260px, (min-width: 768px) 30vw, 46vw"
              className={styles.photoImage}
              unoptimized /* private photo: no copy in the Next.js image cache */
            />
          ) : (
            <span className={styles.placeholder} aria-hidden="true">
              {cardInitials(title)}
            </span>
          )}
          {card.images?.back && <span className={styles.sidesBadge}>2 sides</span>}
        </span>

        <span className={styles.body}>
          <span className={styles.name}>{title}</span>
          <span className={styles.meta}>
            <span className={styles.metaItem}>
              <IconCalendar width={13} height={13} />
              <time className={styles.metaText} dateTime={card.createdAt}>
                {formatDate(card.createdAt)}
              </time>
            </span>
          </span>
        </span>
      </button>

      {firstPhone && (
        <a
          className={styles.call}
          href={`tel:${firstPhone.replace(/[^\d+]/g, "")}`}
          aria-label={`Call ${title}`}
        >
          <IconPhone width={16} height={16} />
        </a>
      )}
    </article>
  );
}
