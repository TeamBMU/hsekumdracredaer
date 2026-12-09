import { COMPANY_KEYWORD_WEIGHT, INDUSTRY_KEYWORDS } from "@/constants/industryKeywords";
import { DEFAULT_INDUSTRY_SLUG } from "@/constants/industries";

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Pre-compile one whole-word regex per keyword
const KEYWORD_PATTERNS = Object.entries(INDUSTRY_KEYWORDS).map(([slug, words]) => ({
  slug,
  patterns: words.map(
    (word) => new RegExp(`(^|[^a-z0-9])${escapeRegex(word.toLowerCase())}([^a-z0-9]|$)`),
  ),
}));

function countMatches(text: string, patterns: RegExp[]) {
  return patterns.reduce((total, pattern) => total + (pattern.test(text) ? 1 : 0), 0);
}

/**
 * Suggest the most likely industry for a card.
 * Company name and designation matches weigh more than the rest of the text.
 * Returns "other" when nothing matches.
 */
export function suggestIndustry(input: {
  company: string | null;
  designation: string | null;
  website: string | null;
  email: string | null;
  fullText: string;
}): string {
  const companyText = [input.company, input.website, input.email?.split("@")[1]]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const designationText = (input.designation ?? "").toLowerCase();
  const fullText = input.fullText.toLowerCase();

  let bestSlug = DEFAULT_INDUSTRY_SLUG;
  let bestScore = 0;

  for (const { slug, patterns } of KEYWORD_PATTERNS) {
    const score =
      countMatches(companyText, patterns) * COMPANY_KEYWORD_WEIGHT +
      countMatches(designationText, patterns) * 2 +
      countMatches(fullText, patterns);

    if (score > bestScore) {
      bestScore = score;
      bestSlug = slug;
    }
  }

  return bestSlug;
}
