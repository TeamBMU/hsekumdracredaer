"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_CARD_FILTERS,
  filterAndSortCards,
  getCityOptions,
  getMonthOptions,
} from "@/lib/utils/cardFilters";
import { IconClose } from "@/components/common/CommonIcons";
import type { Card, CardFilters } from "@/types/card";
import IndustryToolbar from "./IndustryToolbar";
import IndustryCardList from "./IndustryCardList";
import IndustryCardModal from "./IndustryCardModal";
import styles from "./IndustryPanel.module.css";

interface IndustryPanelProps {
  industryName: string;
  cards: Card[];
  initialSearch?: string;
  onClose?: () => void;
}

/** The opened industry: title + toolbar + card grid + detail popup */
export default function IndustryPanel({
  industryName,
  cards,
  initialSearch = "",
  onClose,
}: IndustryPanelProps) {
  const [filters, setFilters] = useState<CardFilters>({ ...DEFAULT_CARD_FILTERS, search: initialSearch });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Looked up in the list, so the popup shows the new details after an edit
  const selected = cards.find((card) => card.id === selectedId);

  const monthOptions = useMemo(() => getMonthOptions(cards), [cards]);
  const cityOptions = useMemo(() => getCityOptions(cards), [cards]);
  const visibleCards = useMemo(() => filterAndSortCards(cards, filters), [cards, filters]);

  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <h3 className={styles.title}>{industryName}</h3>
        {onClose && (
          <button type="button" className={styles.close} onClick={onClose} aria-label={`Close ${industryName}`}>
            <IconClose width={18} height={18} />
          </button>
        )}
      </div>

      <IndustryToolbar
        industryName={industryName}
        filters={filters}
        onChange={setFilters}
        monthOptions={monthOptions}
        cityOptions={cityOptions}
        resultCount={visibleCards.length}
        totalCount={cards.length}
      />

      <IndustryCardList
        cards={visibleCards}
        onSelect={(card) => setSelectedId(card.id)}
        onClearFilters={() => setFilters(DEFAULT_CARD_FILTERS)}
      />

      {selected && (
        <IndustryCardModal
          card={selected}
          industryName={industryName}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
