import type { Card } from "@/types/card";
import IndustryCardItem from "./IndustryCardItem";
import styles from "./IndustryCardList.module.css";

interface IndustryCardListProps {
  cards: Card[];
  onSelect: (card: Card) => void;
  onClearFilters: () => void;
}

export default function IndustryCardList({ cards, onSelect, onClearFilters }: IndustryCardListProps) {
  if (cards.length === 0) {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>No cards match these filters</p>
        <button type="button" className={styles.emptyAction} onClick={onClearFilters}>
          Clear search & filters
        </button>
      </div>
    );
  }

  return (
    <ul className={styles.list}>
      {cards.map((card) => (
        <li key={card.id}>
          <IndustryCardItem card={card} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}
