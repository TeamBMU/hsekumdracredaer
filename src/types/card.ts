/** A saved business card, as stored in the Supabase `cards` table */
export interface Card {
  id: string;
  /** Optional - many saved cards only need the company and a number */
  name: string | null;
  designation: string | null;
  /** Required */
  company: string;
  /** Required (mobile or office number) */
  phone: string;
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
  /** Not stored yet: added together with login */
  createdBy?: string;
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

/**
 * Fields filled automatically from OCR, reviewed by the user before saving.
 * Company and phone may still be missing here - the review form requires them.
 */
export type CardDraft = Omit<
  Card,
  "id" | "frontImagePath" | "backImagePath" | "createdBy" | "createdAt" | "updatedAt" | "images" | "company" | "phone"
> & {
  company: string | null;
  phone: string | null;
};

/** The details staff can edit on a saved card */
export type CardDetails = Omit<CardDraft, "rawText">;

/** Text fields of a draft shown in the review form */
export type CardDraftField = Exclude<keyof CardDraft, "industrySlug" | "rawText">;

/**
 * Fields the scanner is unsure about, with a short reason
 * ("Some letters were hard to read"). Shown highlighted for checking.
 */
export type CardFieldNotes = Partial<Record<CardDraftField, string>>;

/** Answer of the "save card" server action */
export type SaveCardResult = { ok: true } | { ok: false; message: string };

/** Days a deleted card can still be restored before it is erased for good */
export const DELETED_CARD_DAYS = 30;

/** A card in the "Deleted cards" list */
export interface DeletedCard {
  id: string;
  name: string;
  company: string | null;
  deletedAt: string;
  /** Days until it is erased for good */
  daysLeft: number;
}

export type DeletedCardsResult = { ok: true; cards: DeletedCard[] } | { ok: false; message: string };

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
