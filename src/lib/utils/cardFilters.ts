import type { Card, CardFilters } from "@/types/card";
import { cardTitle } from "./cardDisplay";
import { toDayKey, toMonthKey } from "./formatDate";

/**
 * Search / filter / sort for the card list.
 * Pure functions - the same rules will be mirrored in Supabase queries
 * once the database is connected.
 */

export const DEFAULT_CARD_FILTERS: CardFilters = {
  search: "",
  month: "",
  datePreset: "all",
  dateFrom: "",
  dateTo: "",
  sort: "recent",
};

function normalise(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Does a card match a free-text search (company, phone, email, website)? */
export function cardMatchesSearch(card: Card, search: string) {
  const query = normalise(search);
  if (!query) return true;

  const haystack = normalise(
    [cardTitle(card), card.email, card.website]
      .filter(Boolean)
      .join(" "),
  );
  const digits = query.replace(/\D/g, "");
  const phoneDigits = (card.phone ?? "").replace(/\D/g, "");

  // every word must match somewhere ("skyline realty" works)
  const wordsMatch = query.split(" ").every((word) => haystack.includes(word));
  const phoneMatch = digits.length >= 4 && phoneDigits.includes(digits);
  return wordsMatch || phoneMatch;
}

/** First day (YYYY-MM-DD, India time) included by a quick preset */
function presetStartDay(preset: CardFilters["datePreset"], today: Date) {
  const daysBack = preset === "today" ? 0 : preset === "7d" ? 6 : preset === "30d" ? 29 : null;
  if (daysBack === null) return null;
  const start = new Date(today.getTime() - daysBack * 24 * 60 * 60 * 1000);
  return toDayKey(start);
}

export function filterAndSortCards(cards: Card[], filters: CardFilters, today = new Date()) {
  const startDay =
    filters.datePreset === "custom" ? filters.dateFrom || null : presetStartDay(filters.datePreset, today);
  const endDay = filters.datePreset === "custom" ? filters.dateTo || null : null;

  const result = cards.filter((card) => {
    if (!cardMatchesSearch(card, filters.search)) return false;
    if (filters.month && toMonthKey(card.createdAt) !== filters.month) return false;

    if (startDay || endDay) {
      const day = toDayKey(card.createdAt);
      if (startDay && day < startDay) return false;
      if (endDay && day > endDay) return false;
    }
    return true;
  });

  const byName = (a: Card, b: Card) => cardTitle(a).localeCompare(cardTitle(b), "en", { sensitivity: "base" });
  const byDate = (a: Card, b: Card) => a.createdAt.localeCompare(b.createdAt);

  switch (filters.sort) {
    case "oldest":
      return result.sort(byDate);
    case "name-asc":
      return result.sort(byName);
    case "name-desc":
      return result.sort((a, b) => byName(b, a));
    case "recent":
    default:
      return result.sort((a, b) => byDate(b, a));
  }
}

/** Months that have cards, newest first: [{ key: "2026-12", count: 9 }] */
export function getMonthOptions(cards: Card[]) {
  const counts = new Map<string, number>();
  cards.forEach((card) => {
    const key = toMonthKey(card.createdAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return [...counts.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, count]) => ({ key, count }));
}

/** Number of filters in use (search and sort not counted) */
export function countActiveFilters(filters: CardFilters) {
  return [filters.month, filters.datePreset !== "all"].filter(Boolean).length;
}
