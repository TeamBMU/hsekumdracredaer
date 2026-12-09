import { INDIAN_CITIES } from "@/constants/indianCities";
import { PIN_PREFIX_CITIES } from "@/constants/pinCodeCities";

interface CityPattern {
  name: string;
  regex: RegExp;
  length: number;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Built once. Longer names first so "Navi Mumbai" wins over "Mumbai".
const CITY_PATTERNS: CityPattern[] = INDIAN_CITIES.flatMap((city) =>
  [city.name, ...(city.aliases ?? [])].map((label) => ({
    name: city.name,
    regex: new RegExp(`(^|[^a-z])${escapeRegex(label.toLowerCase())}([^a-z]|$)`),
    length: label.length,
  })),
).sort((a, b) => b.length - a.length);

/** 6-digit Indian PIN codes ("560038", "560 038", "560-038") */
const PIN_REGEX = /(?:^|\D)([1-8]\d{2})[\s-]?(\d{3})(?!\d)/g;

/**
 * City from a PIN code ("Bengaluru 560038" -> Bengaluru),
 * used when the city name itself was misread.
 */
export function cityFromPinCode(text: string | null): string | null {
  if (!text) return null;
  for (const match of text.matchAll(PIN_REGEX)) {
    const pin = match[1] + match[2];
    for (const length of [4, 3]) {
      const prefix = pin.slice(0, length);
      if (prefix in PIN_PREFIX_CITIES) {
        const city = PIN_PREFIX_CITIES[prefix];
        if (city) return city;
        break; // known area without a single city: try the next PIN
      }
    }
  }
  return null;
}

export interface CityMatch {
  city: string | null;
  /** true when the name wasn't readable and the PIN code was used */
  fromPinCode: boolean;
}

/**
 * Find the city printed on a card.
 * Looks for the name in the address first, then anywhere in the card text,
 * then falls back to the PIN code.
 */
export function findCity(address: string | null, fullText: string): CityMatch {
  for (const source of [address, fullText]) {
    if (!source) continue;
    const text = source.toLowerCase();
    const match = CITY_PATTERNS.find((pattern) => pattern.regex.test(text));
    if (match) return { city: match.name, fromPinCode: false };
  }
  const city = cityFromPinCode(address) ?? cityFromPinCode(fullText);
  return { city, fromPinCode: Boolean(city) };
}

export function detectCity(address: string | null, fullText: string): string | null {
  return findCity(address, fullText).city;
}
