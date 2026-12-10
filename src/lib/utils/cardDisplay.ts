/** Title shown for a card: the person's name, or the company when there is no name */
export function cardTitle(card: { name: string | null; company: string | null }): string {
  return card.name?.trim() || card.company?.trim() || "Unnamed card";
}

/** Is the title the company (no person's name on the card)? */
export function isCompanyTitle(card: { name: string | null }): boolean {
  return !card.name?.trim();
}
