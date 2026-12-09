"use client";

import { useId, useState } from "react";
import { countActiveFilters, DEFAULT_CARD_FILTERS } from "@/lib/utils/cardFilters";
import { formatMonthKey } from "@/lib/utils/formatDate";
import { IconClose, IconFilter, IconSearch } from "@/components/common/CommonIcons";
import type { CardDatePreset, CardFilters, CardSortOption } from "@/types/card";
import styles from "./IndustryToolbar.module.css";

interface IndustryToolbarProps {
  industryName: string;
  filters: CardFilters;
  onChange: (filters: CardFilters) => void;
  monthOptions: { key: string; count: number }[];
  cityOptions: { name: string; count: number }[];
  resultCount: number;
  totalCount: number;
}

const SORT_OPTIONS: { value: CardSortOption; label: string }[] = [
  { value: "recent", label: "Most recent" },
  { value: "oldest", label: "Oldest first" },
  { value: "name-asc", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
];

const DATE_PRESETS: { value: CardDatePreset; label: string }[] = [
  { value: "all", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "custom", label: "Custom" },
];

export default function IndustryToolbar({
  industryName,
  filters,
  onChange,
  monthOptions,
  cityOptions,
  resultCount,
  totalCount,
}: IndustryToolbarProps) {
  const [showFilters, setShowFilters] = useState(false);
  const id = useId();
  const activeCount = countActiveFilters(filters);

  const set = <K extends keyof CardFilters>(key: K, value: CardFilters[K]) =>
    onChange({ ...filters, [key]: value });

  const clearFilters = () =>
    onChange({ ...DEFAULT_CARD_FILTERS, search: filters.search, sort: filters.sort });

  // Chips summarising what is filtered, each removable
  const chips: { label: string; clear: () => void }[] = [];
  if (filters.datePreset !== "all") {
    const label =
      filters.datePreset === "custom"
        ? `${filters.dateFrom || "…"} → ${filters.dateTo || "…"}`
        : DATE_PRESETS.find((p) => p.value === filters.datePreset)?.label ?? "";
    chips.push({ label, clear: () => onChange({ ...filters, datePreset: "all", dateFrom: "", dateTo: "" }) });
  }
  if (filters.month) chips.push({ label: formatMonthKey(filters.month), clear: () => set("month", "") });
  if (filters.city) chips.push({ label: filters.city, clear: () => set("city", "") });

  return (
    <div className={styles.toolbar}>
      {/* ---------- Search + sort + filter toggle ---------- */}
      <div className={styles.topRow}>
        <div className={styles.search}>
          <IconSearch className={styles.searchIcon} width={18} height={18} />
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search cards"
            value={filters.search}
            onChange={(event) => set("search", event.target.value)}
            aria-label={`Search cards in ${industryName}`}
          />
        </div>

        <button
          type="button"
          className={`${styles.filterToggle} ${showFilters ? styles.filterToggleOn : ""}`}
          onClick={() => setShowFilters((value) => !value)}
          aria-expanded={showFilters}
          aria-controls={`${id}-filters`}
        >
          <IconFilter width={18} height={18} />
          <span>Filters</span>
          {activeCount > 0 && <span className={styles.filterCount}>{activeCount}</span>}
        </button>
      </div>

      {/* ---------- Filter area ---------- */}
      {showFilters && (
        <div id={`${id}-filters`} className={styles.filters}>
          <fieldset className={styles.group}>
            <legend className={styles.groupLabel}>Date added</legend>
            <div className={styles.presets}>
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  className={`${styles.preset} ${filters.datePreset === preset.value ? styles.presetOn : ""}`}
                  aria-pressed={filters.datePreset === preset.value}
                  onClick={() =>
                    onChange({
                      ...filters,
                      datePreset: preset.value,
                      // a date range and a month filter conflict - keep only one
                      month: preset.value === "all" ? filters.month : "",
                    })
                  }
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {filters.datePreset === "custom" && (
              <div className={styles.dateRange}>
                <label className={styles.dateField}>
                  <span>From</span>
                  <input
                    type="date"
                    className={styles.select}
                    value={filters.dateFrom}
                    max={filters.dateTo || undefined}
                    onChange={(event) => set("dateFrom", event.target.value)}
                  />
                </label>
                <label className={styles.dateField}>
                  <span>To</span>
                  <input
                    type="date"
                    className={styles.select}
                    value={filters.dateTo}
                    min={filters.dateFrom || undefined}
                    onChange={(event) => set("dateTo", event.target.value)}
                  />
                </label>
              </div>
            )}
          </fieldset>

          <div className={styles.selects}>
            <label className={styles.group}>
              <span className={styles.groupLabel}>Month</span>
              <select
                className={styles.select}
                value={filters.month}
                onChange={(event) =>
                  onChange({
                    ...filters,
                    month: event.target.value,
                    ...(event.target.value ? { datePreset: "all", dateFrom: "", dateTo: "" } : {}),
                  })
                }
              >
                <option value="">All months</option>
                {monthOptions.map((month) => (
                  <option key={month.key} value={month.key}>
                    {formatMonthKey(month.key)} ({month.count})
                  </option>
                ))}
              </select>
            </label>

            <label className={styles.group}>
              <span className={styles.groupLabel}>Location</span>
              <select
                className={styles.select}
                value={filters.city}
                onChange={(event) => set("city", event.target.value)}
              >
                <option value="">All cities</option>
                {cityOptions.map((city) => (
                  <option key={city.name} value={city.name}>
                    {city.name} ({city.count})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      {/* ---------- Result line: count, chips, sort ---------- */}
      <div className={styles.resultRow}>
        <p className={styles.resultCount} aria-live="polite">
          {resultCount === totalCount ? (
            <>
              <strong>{totalCount}</strong> {totalCount === 1 ? "card" : "cards"}
            </>
          ) : (
            <>
              <strong>{resultCount}</strong> of {totalCount} cards
            </>
          )}
        </p>

        <label className={styles.sort}>
          <span className={styles.visuallyHidden}>Sort cards</span>
          <select
            className={styles.sortSelect}
            value={filters.sort}
            onChange={(event) => set("sort", event.target.value as CardSortOption)}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {chips.length > 0 && (
        <div className={styles.chips}>
          {chips.map((chip) => (
            <button key={chip.label} type="button" className={styles.chip} onClick={chip.clear}>
              {chip.label}
              <IconClose width={14} height={14} />
              <span className={styles.visuallyHidden}>Remove filter</span>
            </button>
          ))}
          {chips.length > 1 && (
            <button type="button" className={styles.clearAll} onClick={clearFilters}>
              Clear all
            </button>
          )}
        </div>
      )}
    </div>
  );
}
