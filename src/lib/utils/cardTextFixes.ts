/**
 * Fixes for typical OCR misreads on business cards, applied before parsing:
 * - emails / websites: "gmaii.com" -> "gmail.com", ".corn" -> ".com",
 *   "skyline. in" -> "skyline.in", "name(at)site.com" -> "name@site.com"
 * - phone numbers: letters that look like digits ("98O45 l2345" -> "98045 12345")
 */

/** Small edit distance (insert / delete / replace one letter = 1) */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** Web endings that are real and common - these are never "fixed" */
export const KNOWN_TLDS = [
  "com", "in", "co.in", "net", "net.in", "org", "org.in", "firm.in", "gen.in", "ind.in",
  "io", "co", "biz", "info", "ai", "app", "tech", "dev", "edu", "edu.in", "ac.in",
  "gov.in", "nic.in", "res.in", "store", "online", "site", "shop", "me", "us", "uk",
  "co.uk", "ae", "sg", "au", "com.au", "ca", "de",
];

/** Free email providers (their domain says nothing about the company) */
export const FREE_MAIL_DOMAINS = [
  "gmail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "hotmail.com", "outlook.com",
  "rediffmail.com", "icloud.com", "live.com", "aol.com", "protonmail.com", "zoho.com",
];

/** Common OCR misreads of web endings */
const TLD_TYPOS: Record<string, string> = {
  corn: "com", con: "com", cam: "com", c0m: "com", comn: "com", coom: "com",
  ln: "in", "1n": "in", im: "in", ir: "in", "co.ln": "co.in", "co.1n": "co.in", "co.im": "co.in",
  "c0.in": "co.in", "org.ln": "org.in", "net.ln": "net.in", "0rg": "org", orq: "org", nel: "net",
};

/** Split "skylinerealty.co.in" into ["skylinerealty", "co.in"] */
export function splitDomain(domain: string): [name: string, tld: string] {
  const lower = domain.toLowerCase();
  const twoPart = KNOWN_TLDS.filter((tld) => tld.includes(".")).find((tld) => lower.endsWith(`.${tld}`));
  const tld = twoPart ?? lower.split(".").slice(-1)[0];
  return [lower.slice(0, lower.length - tld.length - 1), tld];
}

/** Fix the domain part of an email / website */
export function fixDomain(domain: string): string {
  let fixed = domain.toLowerCase().replace(/\.{2,}/g, ".").replace(/^\.|\.$/g, "");

  // ending misreads
  for (const [typo, right] of Object.entries(TLD_TYPOS)) {
    if (fixed.endsWith(`.${typo}`)) {
      fixed = fixed.slice(0, -typo.length) + right;
      break;
    }
  }

  // free-mail providers: "gmaii.com" / "grnail.com" -> "gmail.com"
  if (!FREE_MAIL_DOMAINS.includes(fixed)) {
    const near = FREE_MAIL_DOMAINS.find(
      (provider) => fixed.length >= 7 && editDistance(fixed, provider) <= 2 && fixed[0] === provider[0],
    );
    if (near) fixed = near;
  }
  return fixed;
}

/** Fix a whole email address read by OCR */
export function fixEmail(email: string): string {
  const [local, domain] = email.toLowerCase().replace(/\s/g, "").split("@");
  if (!domain) return email.toLowerCase();
  return `${local.replace(/^[^a-z0-9]+/, "")}@${fixDomain(domain)}`;
}

/** Fix a website read by OCR (keeps the "www." the card shows) */
export function fixWebsite(website: string): string {
  const lower = website.toLowerCase().replace(/\s/g, "");
  const match = lower.match(/^((?:https?:\/\/)?(?:www\.)?)([^/]+)(.*)$/);
  if (!match) return lower;
  return `${match[1]}${fixDomain(match[2])}${match[3]}`;
}

const looksLikeWebLine = (line: string) =>
  /@|\bw{2,3}\b|https?:|\.(?:com|co|in|net|org|io)\b/i.test(line);

/** Letters OCR often reads instead of digits */
const DIGIT_LOOKALIKES: Record<string, string> = {
  O: "0", o: "0", D: "0", Q: "0", l: "1", I: "1", i: "1",
  S: "5", s: "5", B: "8", Z: "2", z: "2", G: "6", b: "6", g: "9", q: "9",
};

/**
 * Inside number groups (phone numbers), swap look-alike letters for the
 * digit: "98O45" -> "98045", "l2345" -> "12345". Separators like " | "
 * and " / " between numbers are left alone.
 */
function fixPhoneChars(line: string) {
  return line
    .split(/(\s+)/)
    .map((token) => {
      const digits = token.replace(/\D/g, "").length;
      const letters = token.replace(/[^A-Za-z]/g, "").length;
      // a number group with one or two odd letters ("98O45", "+9l")
      if (digits < 2 || letters === 0 || letters > 2 || token.length < 3) return token;
      return token.replace(/[A-Za-z]/g, (char) => DIGIT_LOOKALIKES[char] ?? char);
    })
    .join("");
}

/** Clean up email / website lines before the parser looks at them */
function fixWebLine(line: string) {
  return (
    line
      // "name (at) site.com", "name[at]site.com", "name © site.com"
      .replace(/\s*[([{]\s*at\s*[)\]}]\s*/gi, "@")
      .replace(/([a-z0-9])\s*[©®]\s*([a-z0-9])/gi, "$1@$2")
      // spaces around dots and @ inside an address: "site. co. in", "rahul @ site"
      .replace(/([a-z0-9-])\s*\.\s+(?=[a-z]{2,}\b)/gi, "$1.")
      .replace(/([a-z0-9-])\s+\.(?=[a-z]{2,}\b)/gi, "$1.")
      .replace(/([a-z0-9._-])\s+@\s*|\s*@\s+([a-z0-9])/gi, (m) => m.replace(/\s/g, ""))
      // missing dot before the ending: "www.transindiacargo com"
      .replace(/\b(www\.[a-z0-9-]+)\s+(com|in|net|org|co\.in|io)\b/gi, "$1.$2")
      // comma read instead of a dot: "skyline,com"
      .replace(/([a-z0-9-]{2,}),(com|in|net|org|co\.in|io)\b/gi, "$1.$2")
  );
}

const PHONE_LABEL = /^\s*(?:mob(?:ile)?|ph(?:one)?|tel|cell|m|t|p|off(?:ice)?)\s*[:.\-]\s*/i;

/** Only lines that are basically a phone number (not addresses like "Plot B, 400069") */
function fixPhoneLine(line: string) {
  const label = line.match(PHONE_LABEL)?.[0] ?? "";
  const rest = line.slice(label.length);
  const digits = rest.replace(/\D/g, "").length;
  const letters = rest.replace(/[^A-Za-z]/g, "").length;
  if (digits < 6 || letters > 3) return line;
  return label + fixPhoneChars(rest);
}

/** Apply all fixes, line by line */
export function fixOcrText(rawText: string): string {
  return rawText
    .split(/\r?\n/)
    .map((line) => (looksLikeWebLine(line) ? fixWebLine(line) : fixPhoneLine(line)))
    .join("\n");
}
