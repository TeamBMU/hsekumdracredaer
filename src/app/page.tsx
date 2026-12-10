import { after, connection } from "next/server";
import LandingNavbar from "@/components/landing/LandingNavbar";
import LandingHero from "@/components/landing/LandingHero";
import LandingScanner from "@/components/landing/LandingScanner";
import LandingIndustries from "@/components/landing/LandingIndustries";
import LandingFooter from "@/components/landing/LandingFooter";
import { getCards } from "@/lib/supabase/getCards";
import { eraseExpiredCards } from "@/lib/supabase/supabaseAdmin";
import type { Card } from "@/types/card";

export default async function HomePage() {
  // Load the cards fresh on every visit, not once when the site is built
  await connection();

  // Once the page is sent: erase cards that were deleted more than 30 days ago
  after(eraseExpiredCards);

  // If the database is down, the scanner part of the page should still open
  let cards: Card[] = [];
  let loadFailed = false;
  try {
    cards = await getCards();
  } catch (cause) {
    console.error("HomePage: cards could not be loaded:", cause instanceof Error ? cause.message : "unknown");
    loadFailed = true;
  }

  return (
    <>
      <LandingNavbar />
      <main>
        <LandingHero />
        <LandingScanner />
        <LandingIndustries cards={cards} loadFailed={loadFailed} />
      </main>
      <LandingFooter />
    </>
  );
}
