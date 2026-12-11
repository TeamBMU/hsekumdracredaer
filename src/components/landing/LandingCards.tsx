"use client";

import { useMemo, useState } from "react";
import { DEFAULT_CARD_FILTERS, filterAndSortCards, getMonthOptions } from "@/lib/utils/cardFilters";
import DeletedCards from "@/components/industry/DeletedCards";
import IndustryCardList from "@/components/industry/IndustryCardList";
import IndustryCardModal from "@/components/industry/IndustryCardModal";
import IndustryToolbar from "@/components/industry/IndustryToolbar";
import type { Card, CardFilters } from "@/types/card";
import styles from "./LandingCards.module.css";

interface LandingCardsProps {
  cards: Card[];
  /** true when the database could not be reached */
  loadFailed?: boolean;
}

/** All saved cards in one list: search + filters + card grid + detail popup */
export default function LandingCards({ cards, loadFailed = false }: LandingCardsProps) {
  const [filters, setFilters] = useState<CardFilters>(DEFAULT_CARD_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Looked up in the list, so the popup shows the new details after an edit
  const selected = cards.find((card) => card.id === selectedId);

  const monthOptions = useMemo(() => getMonthOptions(cards), [cards]);
  const visibleCards = useMemo(() => filterAndSortCards(cards, filters), [cards, filters]);

  return (
    <section id="cards" className={styles.cards} aria-labelledby="landing-cards-title">
      <div className={styles.inner}>
        <header className={styles.header}>
          <p className={styles.kicker}>Step 2</p>
          <h2 id="landing-cards-title" className={styles.title}>
            Your connections
          </h2>
          {loadFailed ? (
            <p className={styles.loadError} role="alert">
              Cards could not be loaded. Please refresh the page.
            </p>
          ) : (
            <p className={styles.lead}>All the cards you have saved.</p>
          )}
        </header>

        {cards.length > 0 ? (
          <>
            <IndustryToolbar
              filters={filters}
              onChange={setFilters}
              monthOptions={monthOptions}
              resultCount={visibleCards.length}
              totalCount={cards.length}
            />
            <IndustryCardList
              cards={visibleCards}
              onSelect={(card) => setSelectedId(card.id)}
              onClearFilters={() => setFilters(DEFAULT_CARD_FILTERS)}
            />
          </>
        ) : (
          !loadFailed && <p className={styles.empty}>No cards yet</p>
        )}

        {!loadFailed && <DeletedCards cards={cards} />}
      </div>

      {selected && <IndustryCardModal card={selected} onClose={() => setSelectedId(null)} />}
    </section>
  );
}
