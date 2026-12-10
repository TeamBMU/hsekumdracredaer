"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { CARD_IMAGES_BUCKET, createSupabaseAdminClient } from "@/lib/supabase/supabaseAdmin";
import { getCurrentUser } from "@/lib/supabase/supabaseUser";
import { newCardSchema, toCardColumns } from "@/lib/utils/cardSchema";
import type { SaveCardResult } from "@/types/card";

/**
 * Saves one scanned card: check the details -> shrink the photos to WebP ->
 * upload them -> add the row to the `cards` table.
 *
 * Anyone can send a request here, so the login is checked first and nothing
 * that comes from the browser is trusted until it has been checked.
 */

const FULL_SIZE = 1600; // px, longest side
const THUMB_SIZE = 400;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_PHOTO_PIXELS = 40_000_000;
const PHOTO_FORMATS = ["webp", "jpeg", "png"];

const GENERAL_ERROR = "The card could not be saved. Please try again.";

function readDetails(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string") return null;
  try {
    // The database can't store the "null character", which OCR sometimes produces
    return JSON.parse(value.replace(/\\u0000/g, ""));
  } catch {
    return null;
  }
}

/** Full-size and thumbnail WebP of one photo, or null when the file isn't a usable photo */
async function makeWebpVersions(entry: FormDataEntryValue | null) {
  if (!(entry instanceof File) || entry.size === 0 || entry.size > MAX_PHOTO_BYTES) return null;
  try {
    const input = Buffer.from(await entry.arrayBuffer());
    // Look inside the file: the name and type sent by the browser can be faked
    const { format } = await sharp(input).metadata();
    if (!format || !PHOTO_FORMATS.includes(format)) return null;

    const resize = (size: number, quality: number) =>
      sharp(input, { limitInputPixels: MAX_PHOTO_PIXELS })
        .rotate() // turn the photo upright
        .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
    const [full, thumb] = await Promise.all([resize(FULL_SIZE, 82), resize(THUMB_SIZE, 75)]);
    return { full, thumb };
  } catch {
    return null;
  }
}

export async function saveCard(formData: FormData): Promise<SaveCardResult> {
  try {
    if (!(await getCurrentUser())) {
      return { ok: false, message: "You are logged out. Please log in and scan the card again." };
    }

    // 1. Check the details
    const parsed = newCardSchema.safeParse(readDetails(formData.get("details")));
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? GENERAL_ERROR };
    }
    const card = parsed.data;

    // 2. Check and shrink the photos
    const front = await makeWebpVersions(formData.get("front"));
    if (!front) return { ok: false, message: "The front photo could not be used. Please scan the card again." };
    const hasBack = formData.has("back");
    const back = hasBack ? await makeWebpVersions(formData.get("back")) : null;
    if (hasBack && !back) {
      return { ok: false, message: "The back photo could not be used. Please scan the card again." };
    }

    // 3. Upload the photos. The id is made first because the photo paths need it.
    const supabase = createSupabaseAdminClient();
    const bucket = supabase.storage.from(CARD_IMAGES_BUCKET);
    const id = randomUUID();
    const frontPath = `cards/${id}/front.webp`;
    const backPath = back ? `cards/${id}/back.webp` : null;

    const files = [
      { path: frontPath, body: front.full },
      { path: `cards/${id}/front-thumb.webp`, body: front.thumb },
    ];
    if (back && backPath) {
      files.push({ path: backPath, body: back.full }, { path: `cards/${id}/back-thumb.webp`, body: back.thumb });
    }

    /** If a later step fails, don't leave photos behind without a card */
    const removePhotos = async () => {
      const { error } = await bucket.remove(files.map((file) => file.path));
      if (error) console.error("saveCard: could not clean up photos of", id);
    };

    const uploads = await Promise.all(
      files.map((file) => bucket.upload(file.path, file.body, { contentType: "image/webp" })),
    );
    const failedUpload = uploads.find((upload) => upload.error);
    if (failedUpload) {
      console.error("saveCard: photo upload failed:", failedUpload.error?.message);
      await removePhotos();
      return { ok: false, message: GENERAL_ERROR };
    }

    // 4. Add the card to the table
    const { error } = await supabase.from("cards").insert({
      id,
      ...toCardColumns(card),
      front_image_path: frontPath,
      back_image_path: backPath,
      raw_text: card.rawText,
    });
    if (error) {
      // Only the code: the full error can contain the person's phone and email
      console.error("saveCard: adding the card failed, database code", error.code);
      await removePhotos();
      return { ok: false, message: GENERAL_ERROR };
    }

    // Show the new card in the list right away
    revalidatePath("/");
    return { ok: true };
  } catch (cause) {
    console.error("saveCard: unexpected error:", cause instanceof Error ? cause.message : "unknown");
    return { ok: false, message: GENERAL_ERROR };
  }
}
