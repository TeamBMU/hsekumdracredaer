import "server-only"; // the build fails if a browser component ever imports this file
import { createClient } from "@supabase/supabase-js";
import { DELETED_CARD_DAYS } from "@/types/card";

/** Private bucket for card photos (see supabase/migrations/0002) */
export const CARD_IMAGES_BUCKET = "card-images";

/**
 * Supabase client with the SECRET key. It skips all security rules, so use it
 * only in server code, and only after checking the data the browser sent.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) {
    throw new Error("Supabase settings are missing. Check .env.local and restart the server.");
  }

  // No user logs in through this client, so there is no session to keep
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

type SupabaseAdmin = ReturnType<typeof createSupabaseAdminClient>;

/**
 * Erase one card that is in the deleted list: its photos, then its row.
 * Photos go first, so if that fails the card stays in the list and can be
 * tried again, instead of leaving private photos behind that nobody can see.
 * Returns false when the card isn't in the deleted list (restored or gone).
 */
export async function eraseDeletedCard(supabase: SupabaseAdmin, id: string) {
  const found = await supabase.from("cards").select("id").eq("id", id).not("deleted_at", "is", null).maybeSingle();
  if (found.error) throw new Error(`database code ${found.error.code}`);
  if (!found.data) return false;

  const bucket = supabase.storage.from(CARD_IMAGES_BUCKET);
  const folder = `cards/${id}`;
  const photos = await bucket.list(folder);
  if (photos.error) throw new Error(`could not list photos: ${photos.error.message}`);
  if (photos.data.length > 0) {
    const removed = await bucket.remove(photos.data.map((file) => `${folder}/${file.name}`));
    if (removed.error) throw new Error(`could not remove photos: ${removed.error.message}`);
  }

  const { error } = await supabase.from("cards").delete().eq("id", id).not("deleted_at", "is", null);
  if (error) throw new Error(`database code ${error.code}`);
  return true;
}

/** Erase cards that have been in the deleted list for more than 30 days (a few per visit) */
export async function eraseExpiredCards() {
  try {
    const supabase = createSupabaseAdminClient();
    const cutoff = new Date(Date.now() - DELETED_CARD_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase.from("cards").select("id").lt("deleted_at", cutoff).limit(20);
    if (error) throw new Error(`database code ${error.code}`);
    for (const row of data) await eraseDeletedCard(supabase, String(row.id));
  } catch (cause) {
    // Not urgent: the next visit tries again
    console.error("eraseExpiredCards:", cause instanceof Error ? cause.message : "unknown error");
  }
}
