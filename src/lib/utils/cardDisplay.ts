/** Title shown for a card: the company (older cards without one fall back to the person's name) */
export function cardTitle(card: { name: string | null; company: string | null }): string {
  return card.company?.trim() || card.name?.trim() || "Unnamed card";
}
