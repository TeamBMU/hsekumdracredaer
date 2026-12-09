/** A saved business card, as stored in the Supabase `cards` table */
export interface Card {
  id: string;
  name: string;
  designation: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  /** City detected from the address printed on the card */
  city: string | null;
  industrySlug: string;
  notes: string | null;
  /** Storage paths in the private `card-images` bucket (WebP) */
  frontImagePath: string;
  backImagePath: string | null;
  /** Raw OCR text kept for search and re-parsing */
  rawText: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Viewable image links, filled when cards are loaded
   * (signed Supabase Storage URLs once the database is connected).
   */
  images?: CardImageUrls;
}

export interface CardImageUrls {
  /** Full size (up to 1600px) */
  front: string | null;
  /** Small version for lists (400px) */
  frontThumb: string | null;
  back: string | null;
  backThumb: string | null;
}

/** Fields filled automatically from OCR, reviewed by the user before saving */
export type CardDraft = Omit<
  Card,
  "id" | "frontImagePath" | "backImagePath" | "createdBy" | "createdAt" | "updatedAt" | "images"
>;

/** Text fields of a draft shown in the review form */
export type CardDraftField = Exclude<keyof CardDraft, "industrySlug" | "rawText">;

/**
 * Fields the scanner is unsure about, with a short reason
 * ("Some letters were hard to read"). Shown highlighted for checking.
 */
export type CardFieldNotes = Partial<Record<CardDraftField, string>>;

export type CardSortOption = "recent" | "oldest" | "name-asc" | "name-desc";

/** Quick date ranges; "custom" uses dateFrom / dateTo */
export type CardDatePreset = "all" | "today" | "7d" | "30d" | "custom";

export interface CardFilters {
  search: string;
  /** City name, or "" for all */
  city: string;
  /** "YYYY-MM", or "" for all */
  month: string;
  datePreset: CardDatePreset;
  /** "YYYY-MM-DD" (only for the custom preset) */
  dateFrom: string;
  dateTo: string;
  sort: CardSortOption;
}
