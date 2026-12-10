"use client";

import { useMemo, useState, type ReactNode } from "react";
import { INDUSTRIES } from "@/constants/industries";
import { cardMatchesSearch } from "@/lib/utils/cardFilters";
import { useGridColumns } from "@/hooks/useGridColumns";
import DeletedCards from "@/components/industry/DeletedCards";
import IndustryPanel from "@/components/industry/IndustryPanel";
import { IconClose, IconSearch } from "@/components/common/CommonIcons";
import type { Card } from "@/types/card";
import styles from "./LandingIndustries.module.css";

interface LandingIndustriesProps {
  cards: Card[];
  /** true when the database could not be reached */
  loadFailed?: boolean;
}

/**
 * Two-letter badge: "Real Estate" -> "RE", "IT Services" -> "IS",
 * single words use first letter + next consonant: "Restaurants" -> "RS".
 */
function initials(name: string) {
  const words = name.replace(/[^a-z0-9 ]/gi, " ").split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const word = words[0] ?? "";
  const consonant = word.slice(1).match(/[^aeiou]/i)?.[0] ?? word[1] ?? "";
  return (word[0] + consonant).toUpperCase();
}

export default function LandingIndustries({ cards, loadFailed = false }: LandingIndustriesProps) {
  const [query, setQuery] = useState("");
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [showEmpty, setShowEmpty] = useState(false);
  const columns = useGridColumns();

  const cardsByIndustry = useMemo(() => {
    const map = new Map<string, Card[]>();
    cards.forEach((card) => {
      const list = map.get(card.industrySlug) ?? [];
      list.push(card);
      map.set(card.industrySlug, list);
    });
    return map;
  }, [cards]);

  const trimmed = query.trim().toLowerCase();

  const rows = useMemo(() => {
    return INDUSTRIES.map((industry) => {
      const industryCards = cardsByIndustry.get(industry.slug) ?? [];
      const nameMatch = trimmed !== "" && industry.name.toLowerCase().includes(trimmed);
      const matchingCards = trimmed
        ? industryCards.filter((card) => cardMatchesSearch(card, trimmed)).length
        : industryCards.length;
      return { ...industry, total: industryCards.length, matchingCards, nameMatch };
    })
      .filter((row) => {
        if (trimmed) return row.nameMatch || row.matchingCards > 0;
        return row.total > 0 || showEmpty;
      })
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [cardsByIndustry, trimmed, showEmpty]);

  const usedIndustries = cardsByIndustry.size;
  const emptyCount = INDUSTRIES.length - usedIndustries;

  // The open panel goes right after the last tile of the tapped tile's row
  const openIndex = rows.findIndex((row) => row.slug === openSlug);
  const panelAfterIndex =
    openIndex < 0 ? -1 : Math.min(Math.floor(openIndex / columns) * columns + columns - 1, rows.length - 1);
  // which column the open tile is in (for the pointer notch)
  const openColumn = openIndex < 0 ? 0 : openIndex % columns;

  const gridItems: ReactNode[] = [];
  rows.forEach((row, index) => {
    const isOpen = openSlug === row.slug;
    const searchMatchedCards = trimmed !== "" && !row.nameMatch;

    gridItems.push(
      <li key={row.slug} className={styles.tileItem}>
        <button
          type="button"
          className={`${styles.tile} ${isOpen ? styles.tileOpen : ""}`}
          aria-expanded={isOpen}
          aria-controls={isOpen ? `industry-panel-${row.slug}` : undefined}
          onClick={() => setOpenSlug(isOpen ? null : row.slug)}
          disabled={row.total === 0}
        >
          <span className={styles.tileTop}>
            <span className={styles.monogram} aria-hidden="true">
              {initials(row.name)}
            </span>
            {row.total > 0 && (
              <span className={styles.count}>{searchMatchedCards ? row.matchingCards : row.total}</span>
            )}
          </span>
          <span className={styles.tileName}>{row.name}</span>
          <span className={styles.tileMeta}>
            {row.total === 0
              ? "No cards yet"
              : searchMatchedCards
                ? `${row.matchingCards} of ${row.total} match`
                : `${row.total} ${row.total === 1 ? "card" : "cards"}`}
          </span>
        </button>
      </li>,
    );

    if (index === panelAfterIndex && openIndex >= 0) {
      const openRow = rows[openIndex];
      // If the search matched cards (not the industry name), carry it into the panel
      const panelSearch = trimmed && !openRow.nameMatch ? query.trim() : "";
      gridItems.push(
        <li
          key={`panel-${openRow.slug}`}
          id={`industry-panel-${openRow.slug}`}
          className={styles.panel}
          style={{ ["--notch-left" as string]: `calc(${(openColumn + 0.5) / columns} * 100%)` }}
        >
          <IndustryPanel
            key={`${openRow.slug}-${panelSearch}`}
            industryName={openRow.name}
            cards={cardsByIndustry.get(openRow.slug) ?? []}
            initialSearch={panelSearch}
            onClose={() => setOpenSlug(null)}
          />
        </li>,
      );
    }
  });

  return (
    <section id="industries" className={styles.industries} aria-labelledby="landing-industries-title">
      <div className={styles.inner}>
        <header className={styles.header}>
          <p className={styles.kicker}>Step 2</p>
          <h2 id="landing-industries-title" className={styles.title}>
            Your connections
          </h2>
          {loadFailed ? (
            <p className={styles.sampleNote} role="alert">
              Cards could not be loaded. Please refresh the page.
            </p>
          ) : (
            <p className={styles.lead}>
              <strong>{cards.length}</strong> {cards.length === 1 ? "card" : "cards"} across{" "}
              <strong>{usedIndustries}</strong> {usedIndustries === 1 ? "industry" : "industries"}
            </p>
          )}
        </header>

        {/* ---------- Search ---------- */}
        <div className={styles.search}>
          <IconSearch className={styles.searchIcon} />
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search industry, name, company, city…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search industries and cards"
          />
          {query && (
            <button
              type="button"
              className={styles.searchClear}
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <IconClose width={18} height={18} />
            </button>
          )}
        </div>

        {/* ---------- Industry grid (2 per row on phones) ---------- */}
        {rows.length > 0 ? (
          <ul className={styles.grid}>{gridItems}</ul>
        ) : trimmed ? (
          <p className={styles.empty}>No industries or cards match “{query}”.</p>
        ) : (
          !loadFailed && <p className={styles.empty}>No cards yet</p>
        )}

        {!trimmed && emptyCount > 0 && (
          <button
            type="button"
            className={styles.showEmpty}
            onClick={() => setShowEmpty((value) => !value)}
          >
            {showEmpty ? "Hide empty industries" : `Show all industries (${emptyCount} without cards)`}
          </button>
        )}

        {!loadFailed && <DeletedCards cards={cards} />}
      </div>
    </section>
  );
}
