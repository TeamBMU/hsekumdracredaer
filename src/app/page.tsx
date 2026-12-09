import LandingNavbar from "@/components/landing/LandingNavbar";
import LandingHero from "@/components/landing/LandingHero";
import LandingScanner from "@/components/landing/LandingScanner";
import LandingIndustries from "@/components/landing/LandingIndustries";
import LandingFooter from "@/components/landing/LandingFooter";
import { SAMPLE_CARDS } from "@/data/sampleCards";

export default function HomePage() {
  // TEMPORARY: sample cards until Supabase is connected
  const cards = SAMPLE_CARDS;

  return (
    <>
      <LandingNavbar />
      <main>
        <LandingHero />
        <LandingScanner />
        <LandingIndustries cards={cards} isSample />
      </main>
      <LandingFooter />
    </>
  );
}
