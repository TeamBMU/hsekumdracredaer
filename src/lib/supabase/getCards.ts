import "server-only";
import { CARD_IMAGES_BUCKET, createSupabaseAdminClient } from "@/lib/supabase/supabaseAdmin";
import type { Card } from "@/types/card";

/** How long a photo link works (the photos are private) */
const PHOTO_LINK_SECONDS = 60 * 60;
/** Supabase returns at most 1000 rows per request */
const PAGE_SIZE = 1000;

// raw_text is left out on purpose: lists don't need it, and it is personal data
const CARD_COLUMNS =
  "id, name, designation, company, phone, email, website, address, city, industry_slug, notes, front_image_path, back_image_path, created_at, updated_at";

interface CardRow {
  id: string;
  name: string | null;
  designation: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  industry_slug: string;
  notes: string | null;
  front_image_path: string;
  back_image_path: string | null;
  created_at: string;
  updated_at: string;
}

type SupabaseAdmin = ReturnType<typeof createSupabaseAdminClient>;

/** "cards/1/front.webp" -> "cards/1/front-thumb.webp" */
function thumbPath(path: string) {
  return path.replace(/\.webp$/, "-thumb.webp");
}

async function fetchRows(supabase: SupabaseAdmin) {
  const rows: CardRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("cards")
      .select(CARD_COLUMNS)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + PAGE_SIZE - 1)
      .returns<CardRow[]>();
    if (error) throw new Error(`Could not read the cards (database code ${error.code})`);
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

/** Temporary link for every photo: path -> link */
async function signPhotoLinks(supabase: SupabaseAdmin, paths: string[]) {
  const links = new Map<string, string>();
  for (let start = 0; start < paths.length; start += PAGE_SIZE) {
    const { data, error } = await supabase.storage
      .from(CARD_IMAGES_BUCKET)
      .createSignedUrls(paths.slice(start, start + PAGE_SIZE), PHOTO_LINK_SECONDS);
    if (error) {
      // Cards without photos are still useful, so carry on (the app shows initials instead)
      console.error("getCards: could not make photo links:", error.message);
      continue;
    }
    data.forEach((item) => {
      if (item.path && item.signedUrl) links.set(item.path, item.signedUrl);
    });
  }
  return links;
}

/** All saved cards (not the deleted ones), newest first, with viewable photo links */
export async function getCards(): Promise<Card[]> {
  const supabase = createSupabaseAdminClient();
  const rows = await fetchRows(supabase);

  const paths = rows.flatMap((row) =>
    [row.front_image_path, row.back_image_path]
      .filter((path): path is string => Boolean(path))
      .flatMap((path) => [path, thumbPath(path)]),
  );
  const links = await signPhotoLinks(supabase, paths);
  const linkOf = (path: string | null) => (path ? (links.get(path) ?? null) : null);

  // Database names (industry_slug) -> app names (industrySlug)
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    designation: row.designation,
    // older cards may have been saved without these
    company: row.company ?? "",
    phone: row.phone ?? "",
    email: row.email,
    website: row.website,
    address: row.address,
    city: row.city,
    industrySlug: row.industry_slug,
    notes: row.notes,
    frontImagePath: row.front_image_path,
    backImagePath: row.back_image_path,
    rawText: null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    images: {
      front: linkOf(row.front_image_path),
      frontThumb: linkOf(thumbPath(row.front_image_path)),
      back: linkOf(row.back_image_path),
      backThumb: linkOf(row.back_image_path && thumbPath(row.back_image_path)),
    },
  }));
}
