import { findPhoneNumbersInText } from "libphonenumber-js";
import type { CardDraft, CardFieldNotes } from "@/types/card";
import { detectCity, findCity } from "./cityDetector";
import { suggestIndustry } from "./industrySuggester";
import {
  FREE_MAIL_DOMAINS,
  KNOWN_TLDS,
  editDistance,
  fixEmail,
  fixOcrText,
  fixWebsite,
  splitDomain,
} from "./cardTextFixes";

/**
 * Turns raw OCR text from a business card into structured fields.
 * Heuristic - the user always reviews the result before saving.
 */

const EMAIL_REGEX = /[a-z0-9._%+-]+\s?@\s?[a-z0-9.-]+\.[a-z]{2,}/gi;
const WEBSITE_REGEX =
  /\b((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|co\.in|net|org|org\.in|io|co|biz|info|ai|app|tech|edu|gov\.in|nic\.in|ac\.in|store|online|site)(?:\/[^\s]*)?)\b/gi;
const PIN_CODE_REGEX = /\b\d{3}\s?\d{3}\b/;
/** A line that is only a web address: "pixelforge.co.in", "www.site.com/contact" */
const BARE_DOMAIN_LINE = /^(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i;

const DESIGNATION_WORDS = [
  "ceo", "cto", "coo", "cfo", "cmo", "md", "vp", "avp", "gm", "agm", "dgm",
  "founder", "co-founder", "cofounder", "owner", "proprietor", "partner", "director",
  "managing director", "chairman", "president", "head", "manager", "executive",
  "officer", "lead", "engineer", "consultant", "advisor", "adviser", "associate",
  "specialist", "analyst", "architect", "designer", "developer", "coordinator",
  "representative", "sales", "marketing", "business development", "principal",
  "professor", "advocate", "chartered accountant", "doctor", "surgeon", "physician",
  "trainer", "coach", "agent", "administrator", "secretary", "supervisor", "intern",
  "hr", "accountant", "auditor", "photographer", "planner", "stylist", "chef",
  "dentist", "dermatologist", "physiotherapist", "therapist",
];

const COMPANY_WORDS = [
  "pvt", "pvt.", "private", "limited", "ltd", "ltd.", "llp", "inc", "inc.", "corp",
  "corporation", "company", "co.", "& co", "group", "enterprises", "enterprise",
  "industries", "solutions", "technologies", "technology", "tech", "systems",
  "services", "associates", "consultants", "consultancy", "agency", "studio",
  "studios", "traders", "trading", "exports", "imports", "international", "global",
  "ventures", "labs", "realty", "realtors", "properties", "estates", "builders",
  "developers", "infra", "infotech", "software", "analytics", "foundation",
  "trust", "hospital", "clinic", "academy", "institute", "school", "college",
  "university", "hotel", "restaurant", "store", "stores", "mart", "motors",
  "pharma", "chemicals", "textiles", "logistics", "cargo", "media", "digital", "marketing",
  "cafe", "café", "kitchen", "salon", "boutique", "jewellers", "bakery", "foods",
  "interiors", "insurance", "brokers", "photography",
];

/** Words that almost always mean the line is an address */
const STRONG_ADDRESS_WORDS = [
  "road", "rd", "rd.", "street", "st.", "lane", "marg", "nagar", "colony", "sector",
  "plot", "floor", "flr", "bldg", "near", "opp", "opp.", "opposite", "behind",
  "layout", "chowk", "nh", "district", "dist", "taluk", "tehsil", "p.o", "pin",
  "pincode", "shop no", "office no", "no.", "#", "h.no", "flat", "midc", "gidc",
  "bypass", "survey no", "sy no", "s.no",
];

/**
 * Words that are also common in company names ("The Brew House Cafe",
 * "Tech Park Solutions"). They count as address only when the line also
 * has a number or a comma ("12, Shanti House").
 */
const WEAK_ADDRESS_WORDS = [
  "house", "park", "estate", "plaza", "main", "area", "complex", "circle", "tower",
  "towers", "mall", "society", "building", "apartment", "apartments", "block",
  "phase", "junction", "wing", "post", "cross", "highway", "village", "india",
];

const ADDRESS_WORDS = [...STRONG_ADDRESS_WORDS, ...WEAK_ADDRESS_WORDS];

/** Labels in front of values: "Mob: ", "E. ", "Web - ", "Ww: " */
const LABEL_PREFIX =
  /^(?:name|mob(?:ile)?|ph(?:one)?|tel|cell|m|t|e|email|e-mail|web(?:site)?|add(?:ress)?|addr|off(?:ice)?)\s*[:.\-]\s*|^w{1,3}\s*[:\-]\s*/i;

/** Email names that are not a person ("info@", "sales@") */
const GENERIC_MAILBOXES = [
  "info", "contact", "sales", "admin", "hello", "office", "enquiry", "enquiries",
  "support", "mail", "hr", "accounts", "care", "help", "team", "careers", "marketing",
];

function hasWord(line: string, words: string[]) {
  const lower = ` ${line.toLowerCase()} `;
  return words.some((word) => {
    const w = word.toLowerCase();
    // phrase / symbol words: simple contains; plain words: whole-word match
    if (/[^a-z]/.test(w)) return lower.includes(w);
    return new RegExp(`[^a-z]${w}[^a-z]`).test(lower);
  });
}

function isAddressLine(line: string) {
  return (
    PIN_CODE_REGEX.test(line) ||
    hasWord(line, STRONG_ADDRESS_WORDS) ||
    (hasWord(line, WEAK_ADDRESS_WORDS) && /[\d,]/.test(line))
  );
}

/** Max plain lines allowed between two address lines to join them into one block */
const ADDRESS_GAP_LINES = 2;

/**
 * Phone numbers on a card, formatted:
 * mobiles/landlines "+91 98450 12345", toll-free "1800 123 4567".
 * Each line is split at , / | ; and "or" first, so numbers written
 * together ("+919876543210,9123456789") are read separately.
 */
function extractPhones(rawText: string): string[] {
  const chunks = rawText
    .split(/\r?\n/)
    .flatMap((line) => line.split(/\s*(?:[,/|;]|\bor\b)\s*/i));

  const phones: string[] = [];
  for (const chunk of chunks) {
    if (chunk.replace(/\D/g, "").length < 8) continue;
    const hasExtLabel = /\b(?:ext|extn|extension|x)\b\.?/i.test(chunk);

    for (const found of findPhoneNumbersInText(chunk, { defaultCountry: "IN" })) {
      const number = found.number;
      const national = String(number.nationalNumber);
      let formatted = /^18[06]0/.test(national)
        ? number.formatNational() // toll-free: no +91
        : number.formatInternational();
      // keep an extension only when the card actually says "Ext"
      if (!hasExtLabel) formatted = formatted.replace(/\s*ext\..*$/i, "");
      if (!phones.includes(formatted)) phones.push(formatted);
    }
  }
  return phones;
}

/** Remove OCR noise from a line */
function cleanLine(line: string) {
  let cleaned = line
    .replace(/[|¦_~`«»“”"'^*]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    // stray symbols at the end of a line ("Foods€;", "Director ;")
    .replace(/\s*[^A-Za-z0-9).&\s]+$/, "")
    .trim();
  // In an UPPERCASE line, a lone lowercase letter is noise: "PRIME PLOTS g& ESTATES"
  const upperWords = cleaned.split(" ").filter((word) => /^[A-Z&.]{2,}$/.test(word)).length;
  if (upperWords >= 2) {
    cleaned = cleaned.replace(/(^|\s)[a-z](?=&|\s|$)/g, "$1").replace(/\s{2,}/g, " ").trim();
  }
  return cleaned;
}

function letterRatio(line: string) {
  const letters = line.replace(/[^a-z]/gi, "").length;
  return line.length ? letters / line.length : 0;
}

/** Title-case a name, keeping prefixes like Dr., CA, Er., Adv. in their usual form */
function toTitleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/\b([a-z])/g, (c) => c.toUpperCase())
    .replace(/^Dr\b\.?/, "Dr.")
    .replace(/^Ca\b\.?/, "CA")
    .replace(/^Er\b\.?/, "Er.")
    .replace(/^Adv\b\.?/, "Adv.")
    .replace(/^Prof\b\.?/, "Prof.");
}

/**
 * OCR often reads a capital "I" as a lowercase "l" ("Iyer" -> "lyer").
 * If the other words start with a capital, a word starting with "l" is fixed.
 */
function fixCapitalI(line: string) {
  const words = line.split(/\s+/);
  const othersCapitalised = words.some((word) => /^[A-Z]/.test(word));
  if (!othersCapitalised) return line;
  return words.map((word) => (/^l[a-z]/.test(word) ? `I${word.slice(1)}` : word)).join(" ");
}

const NAME_PREFIX = /^(dr|mr|mrs|ms|er|ca|adv|prof)\.?\s+/i;

function looksLikePersonName(line: string) {
  const words = line.replace(NAME_PREFIX, "").split(/\s+/);
  return (
    words.length >= 1 &&
    words.length <= 4 &&
    line.length <= 40 &&
    /^[a-z.\s'-]+$/i.test(line) &&
    letterRatio(line) > 0.75 &&
    !hasWord(line, COMPANY_WORDS) &&
    !hasWord(line, DESIGNATION_WORDS) &&
    !hasWord(line, ADDRESS_WORDS)
  );
}

/** "rahul.sharma23" -> ["rahul", "sharma"] (letters-only parts of an email name) */
function emailNameParts(email: string | null): string[] {
  if (!email) return [];
  const local = email.split("@")[0].toLowerCase();
  if (GENERIC_MAILBOXES.includes(local.replace(/[^a-z]/g, ""))) return [];
  return local.split(/[._\-\d]+/).filter((part) => part.length >= 3);
}

/** Letters only, lowercase: "Skyline Realty Pvt. Ltd." -> "skylinerealtypvtltd" */
const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Does this line look like the company behind the domain? ("Skyline Realty" ~ skylinerealty.in) */
function matchesDomain(line: string, domainName: string | null) {
  if (!domainName || domainName.length < 4) return false;
  const text = compact(line);
  if (text.length < 4) return false;
  const probe = domainName.slice(0, Math.min(6, domainName.length));
  return text.includes(probe) || domainName.includes(text.slice(0, Math.min(8, text.length)));
}

/**
 * Use the email to correct small misreads in the name:
 * "Gauray Jain" + gaurav@... -> "Gaurav Jain"
 */
function correctNameWithEmail(name: string, parts: string[]) {
  if (!parts.length) return { name, changed: false };
  let changed = false;
  const words = name.split(/\s+/).map((word) => {
    const lower = word.toLowerCase().replace(/[^a-z]/g, "");
    if (lower.length < 4) return word;
    const match = parts.find((part) => part !== lower && part.length === lower.length && editDistance(part, lower) === 1);
    if (!match) return word;
    changed = true;
    return match[0].toUpperCase() + match.slice(1);
  });
  return { name: words.join(" "), changed };
}

export interface ParsedCard {
  draft: CardDraft;
  /** fields that were guessed or corrected - worth a second look */
  notes: CardFieldNotes;
}

/** Parse card text and explain which fields were guessed or corrected */
export function parseCard(rawText: string): ParsedCard {
  const notes: CardFieldNotes = {};
  const text = fixOcrText(rawText);

  const allLines = text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((line) => line.length > 1 && letterRatio(line.replace(/\d/g, "a")) > 0.5);

  // ---- Email ----
  const rawEmails = Array.from(text.matchAll(EMAIL_REGEX), (m) => m[0].replace(/\s/g, "").toLowerCase());
  const emails = rawEmails.map(fixEmail);
  let email = emails[0] ?? null;
  if (email && rawEmails[0] !== email) notes.email = "Corrected a likely misread - please check";

  // ---- Website (ignore the domain part of emails) ----
  const textWithoutEmails = text.replace(EMAIL_REGEX, " ");
  const websites = Array.from(textWithoutEmails.matchAll(WEBSITE_REGEX), (m) => fixWebsite(m[1]));
  let website = websites[0] ?? null;

  // ---- Email <-> website: the same company domain read twice ----
  const emailDomain = email?.split("@")[1] ?? null;
  const webDomain = website?.replace(/^(?:https?:\/\/)?(?:www\.)?/, "").split("/")[0] ?? null;
  if (emailDomain && webDomain && emailDomain !== webDomain && !FREE_MAIL_DOMAINS.includes(emailDomain)) {
    if (editDistance(emailDomain, webDomain) <= 2) {
      const emailKnown = KNOWN_TLDS.includes(splitDomain(emailDomain)[1]);
      const webKnown = KNOWN_TLDS.includes(splitDomain(webDomain)[1]);
      if (webKnown && !emailKnown) {
        email = `${email!.split("@")[0]}@${webDomain}`;
        notes.email = "Corrected using the website - please check";
      } else if (emailKnown && !webKnown) {
        website = website!.replace(webDomain, emailDomain);
        notes.website = "Corrected using the email - please check";
      } else {
        notes.email = "Email and website differ slightly - please check";
        notes.website = notes.email;
      }
    }
  }
  if (!website && emailDomain && !FREE_MAIL_DOMAINS.includes(emailDomain)) {
    website = `www.${emailDomain}`;
    notes.website = "Guessed from the email address";
  }
  const companyDomain =
    (webDomain && splitDomain(webDomain)[0]) ||
    (emailDomain && !FREE_MAIL_DOMAINS.includes(emailDomain) ? splitDomain(emailDomain)[0] : null);
  const companyDomainName = companyDomain ? companyDomain.split(".").slice(-1)[0] : null;

  // ---- Phones (Indian numbers by default, all numbers on the card) ----
  const phoneList = extractPhones(text);
  const phone = phoneList.length ? phoneList.join(", ") : null;

  // Lines that are only contact details are not candidates for name/company/address
  const isContactLine = (line: string) =>
    /@/.test(line) ||
    /^(?:\w\s+)?(?:www\.|https?:)/i.test(line) || // also a label that lost its colon: "W www..."
    BARE_DOMAIN_LINE.test(line) ||
    // phone line: many digits, and not an address line with a PIN code
    (line.replace(/[^0-9]/g, "").length >= 8 && !isAddressLine(line));

  const lines = allLines
    .map((line) => line.replace(LABEL_PREFIX, "").trim())
    .filter((line) => line.length > 1 && !isContactLine(line));

  // ---- Address: one block from the first to the last address line ----
  // Plain lines in between ("Baner Balewadi") are part of the address too,
  // unless they look like a company or a designation.
  const addressIndexes = lines
    .map((line, index) => (isAddressLine(line) ? index : -1))
    .filter((index) => index >= 0);
  const addressLines: string[] = [];
  addressIndexes.forEach((index, i) => {
    const previous = addressIndexes[i - 1];
    if (previous !== undefined && index - previous - 1 <= ADDRESS_GAP_LINES) {
      for (let gap = previous + 1; gap < index; gap++) {
        const line = lines[gap];
        if (!hasWord(line, COMPANY_WORDS) && !hasWord(line, DESIGNATION_WORDS)) {
          addressLines.push(line);
        }
      }
    }
    addressLines.push(lines[index]);
  });
  const address = addressLines.length
    ? addressLines.map((line) => line.replace(/[,\s]+$/, "")).join(", ")
    : null;

  // ---- Designation ----
  const designationIndex = lines.findIndex(
    (line) =>
      !addressLines.includes(line) &&
      hasWord(line, DESIGNATION_WORDS) &&
      line.split(/\s+/).length <= 6,
  );
  const designation = designationIndex >= 0 ? lines[designationIndex] : null;

  // ---- Company: a line matching the web domain wins, then company words ----
  const freeLine = (line: string) => line !== designation && !addressLines.includes(line);
  const emailParts = emailNameParts(email);
  const isPersonFromEmail = (line: string) =>
    emailParts.some((part) => compact(line).includes(part));
  let company =
    lines.find(
      (line) => freeLine(line) && matchesDomain(line, companyDomainName) && !isPersonFromEmail(line),
    ) ??
    lines.find((line) => freeLine(line) && hasWord(line, COMPANY_WORDS)) ??
    null;

  // ---- Name: matches the email name, else near the designation ----
  const isNameCandidate = (line: string | undefined): line is string =>
    Boolean(line) && line !== company && !addressLines.includes(line!) && looksLikePersonName(line!);
  const nameCandidates = [
    ...lines.filter((line) => isNameCandidate(line) && isPersonFromEmail(line)),
    lines[designationIndex - 1],
    lines[designationIndex + 1],
    ...lines,
  ].filter(isNameCandidate);
  const rawName = nameCandidates[0] ?? "";
  let name = rawName ? toTitleCase(fixCapitalI(rawName)) : "";
  if (name) {
    const corrected = correctNameWithEmail(name, emailParts);
    if (corrected.changed) {
      name = corrected.name;
      notes.name = "Corrected using the email - please check";
    }
  } else if (emailParts.length) {
    name = toTitleCase(emailParts.slice(0, 2).join(" "));
    notes.name = "Guessed from the email address";
  }

  // ---- Company fallback: first prominent line that isn't anything else ----
  if (!company) {
    company =
      lines.find(
        (line) =>
          line !== rawName &&
          line !== designation &&
          !addressLines.includes(line) &&
          letterRatio(line) > 0.6 &&
          line.length >= 3,
      ) ?? null;
    if (company) notes.company = "Best guess - please check";
  }
  if (!company && companyDomainName) {
    company = companyDomainName.toUpperCase();
    notes.company = "Guessed from the website";
  }

  const { city, fromPinCode } = findCity(address, text);
  if (fromPinCode) notes.city = "Found from the PIN code - please check";

  const industrySlug = suggestIndustry({
    company,
    designation,
    website,
    email,
    fullText: text,
  });

  return {
    draft: {
      name,
      designation,
      company,
      phone,
      email,
      website,
      address,
      city,
      industrySlug,
      notes: null,
      rawText: rawText.trim() || null,
    },
    notes,
  };
}

export function parseCardText(rawText: string): CardDraft {
  return parseCard(rawText).draft;
}

/**
 * Merge text from the back of the card: only fills fields that are still empty,
 * and appends the raw text.
 */
export function mergeBackSide(front: CardDraft, backRawText: string): ParsedCard {
  const { draft: back, notes: backNotes } = parseCard(backRawText);
  const notes: CardFieldNotes = {};
  const rawText = [front.rawText, backRawText.trim()].filter(Boolean).join("\n\n--- back ---\n\n");

  const merged: CardDraft = { ...front, rawText: rawText || null };
  const fields = ["name", "designation", "company", "phone", "email", "website", "address"] as const;
  for (const field of fields) {
    if (!front[field] && back[field]) {
      merged[field] = back[field] as string;
      if (backNotes[field]) notes[field] = backNotes[field];
    }
  }
  merged.city = front.city ?? detectCity(merged.address, rawText);
  return { draft: merged, notes };
}
