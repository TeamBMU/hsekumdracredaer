"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient, eraseDeletedCard } from "@/lib/supabase/supabaseAdmin";
import { getCurrentUser } from "@/lib/supabase/supabaseUser";
import { cardTitle } from "@/lib/utils/cardDisplay";
import { cardDetailsSchema, toCardColumns } from "@/lib/utils/cardSchema";
import { DELETED_CARD_DAYS, type DeletedCardsResult, type SaveCardResult } from "@/types/card";

/**
 * Edit, delete, restore and erase saved cards.
 *
 * Every function exported here can be called by anyone who can reach the site,
 * so each one first checks that the caller is logged in. Keep doing that for
 * new functions: the proxy alone is not enough.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DELETED_LISTED = 200;

const cardId = z.uuid();

function failed(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

const LOGGED_OUT = failed("You are logged out. Please refresh the page and log in again.");

/** Logs the reason without personal data (full database errors can contain phone numbers) */
function logProblem(action: string, cause: unknown) {
  console.error(`${action}:`, cause instanceof Error ? cause.message : "unknown error");
}

/** Change the details of a card */
export async function updateCard(id: string, details: unknown): Promise<SaveCardResult> {
  if (!(await getCurrentUser())) return LOGGED_OUT;
  const tryAgain = failed("The changes could not be saved. Please try again.");
  if (!cardId.safeParse(id).success) return tryAgain;

  const parsed = cardDetailsSchema.safeParse(details);
  if (!parsed.success) return failed(parsed.error.issues[0]?.message ?? tryAgain.message);

  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("cards")
      .update(toCardColumns(parsed.data))
      .eq("id", id)
      .is("deleted_at", null)
      .select("id");
    if (error) throw new Error(`database code ${error.code}`);
    if (data.length === 0) return failed("This card was deleted. Please refresh the page.");
  } catch (cause) {
    logProblem("updateCard", cause);
    return tryAgain;
  }

  revalidatePath("/");
  return { ok: true };
}

/** Move a card to the deleted list, or back out of it */
async function setDeleted(id: string, deleted: boolean): Promise<SaveCardResult> {
  if (!(await getCurrentUser())) return LOGGED_OUT;
  const tryAgain = failed(`The card could not be ${deleted ? "deleted" : "restored"}. Please try again.`);
  if (!cardId.safeParse(id).success) return tryAgain;

  try {
    const query = createSupabaseAdminClient()
      .from("cards")
      .update({ deleted_at: deleted ? new Date().toISOString() : null })
      .eq("id", id);
    // Only a card in the other state: deleting twice must not restart the 30 days
    const { data, error } = await (
      deleted ? query.is("deleted_at", null) : query.not("deleted_at", "is", null)
    ).select("id");
    if (error) throw new Error(`database code ${error.code}`);
    if (data.length === 0) return failed("This card was already changed. Please refresh the page.");
  } catch (cause) {
    logProblem(deleted ? "deleteCard" : "restoreCard", cause);
    return tryAgain;
  }

  revalidatePath("/");
  return { ok: true };
}

/** Hide a card. It stays in the deleted list for 30 days. */
export async function deleteCard(id: string): Promise<SaveCardResult> {
  return setDeleted(id, true);
}

/** Bring a deleted card back */
export async function restoreCard(id: string): Promise<SaveCardResult> {
  return setDeleted(id, false);
}

/** Erase a deleted card and its photos for good. This can't be undone. */
export async function deleteCardForever(id: string): Promise<SaveCardResult> {
  if (!(await getCurrentUser())) return LOGGED_OUT;
  const tryAgain = failed("The card could not be deleted. Please try again.");
  if (!cardId.safeParse(id).success) return tryAgain;

  try {
    const erased = await eraseDeletedCard(createSupabaseAdminClient(), id);
    return erased ? { ok: true } : failed("This card was already changed. Please refresh the page.");
  } catch (cause) {
    logProblem("deleteCardForever", cause);
    return tryAgain;
  }
}

/** The deleted list, newest first. Phone numbers and emails are not sent. */
export async function getDeletedCards(): Promise<DeletedCardsResult> {
  if (!(await getCurrentUser())) return LOGGED_OUT;
  try {
    const { data, error } = await createSupabaseAdminClient()
      .from("cards")
      .select("id, name, company, deleted_at")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(MAX_DELETED_LISTED);
    if (error) throw new Error(`database code ${error.code}`);

    const now = Date.now();
    const cards = data.map((row) => {
      const deletedAt = String(row.deleted_at);
      const eraseTime = new Date(deletedAt).getTime() + DELETED_CARD_DAYS * DAY_MS;
      return {
        id: String(row.id),
        name: cardTitle(row),
        // without a name the company is already shown as the title
        company: row.name ? (row.company as string | null) : null,
        deletedAt,
        daysLeft: Math.max(0, Math.ceil((eraseTime - now) / DAY_MS)),
      };
    });
    return { ok: true, cards };
  } catch (cause) {
    logProblem("getDeletedCards", cause);
    return failed("Deleted cards could not be loaded. Please try again.");
  }
}
