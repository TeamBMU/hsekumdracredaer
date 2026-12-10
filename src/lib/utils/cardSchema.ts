import { z } from "zod";
import { INDUSTRIES } from "@/constants/industries";

/**
 * Checks for the details of a card, shared by "Save card" and "Edit card" so
 * both follow the same rules. The length limits match the database
 * (supabase/migrations/0001).
 */

const MAX_RAW_TEXT = 20_000;

/** Optional text box: spaces trimmed, empty becomes null */
function optionalText(label: string, max: number) {
  return z
    .string()
    .trim()
    .max(max, `${label} is too long (max ${max} letters).`)
    .nullish()
    .transform((value) => value || null);
}

/** Text box that must be filled */
function requiredText(label: string, max: number, message: string) {
  return z
    .string({ error: message })
    .trim()
    .min(1, message)
    .max(max, `${label} is too long (max ${max} letters).`);
}

/** The details staff can type or change */
export const cardDetailsSchema = z.object({
  name: optionalText("Name", 120),
  designation: optionalText("Designation", 120),
  company: requiredText("Company", 160, "Please enter the company."),
  phone: requiredText("Phone", 200, "Please enter the phone number."),
  email: optionalText("Email", 320),
  website: optionalText("Website", 255),
  address: optionalText("Address", 500),
  city: optionalText("City", 80),
  notes: optionalText("Notes", 2000),
  industrySlug: z
    .string()
    .refine((slug) => INDUSTRIES.some((industry) => industry.slug === slug), "Please choose an industry from the list."),
});

/** A newly scanned card: the details + the text read from the photo */
export const newCardSchema = cardDetailsSchema.extend({
  // Long scanned text is cut, not refused: staff can't see or fix it
  rawText: z
    .string()
    .nullish()
    .transform((value) => value?.slice(0, MAX_RAW_TEXT) || null),
});

/** Card details -> column names of the `cards` table */
export function toCardColumns(details: z.output<typeof cardDetailsSchema>) {
  return {
    name: details.name,
    designation: details.designation,
    company: details.company,
    phone: details.phone,
    email: details.email,
    website: details.website,
    address: details.address,
    city: details.city,
    notes: details.notes,
    industry_slug: details.industrySlug,
  };
}
