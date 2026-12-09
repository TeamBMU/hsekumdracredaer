import styles from "./LandingHero.module.css";

export default function LandingHero() {
  return (
    <section className={styles.hero} aria-labelledby="landing-hero-title">
      {/* Decorative slanted bars, echoing the three green bars in the BMU logo */}
      <div className={styles.bars} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      <div className={styles.content}>
        <p className={styles.eyebrow}>
          <span className={styles.eyebrowDot} aria-hidden="true" />
          Hello from BMU
        </p>

        <h1 id="landing-hero-title" className={styles.title}>
          Where Every Handshake Becomes a{" "}
          <span className={styles.highlight}>Connection</span>
        </h1>

        <p className={styles.subtitle}>
          Scan a business card and keep every contact organised by industry.
        </p>

        <a href="#scan" className={styles.cta}>
          Scan a Card
          <svg
            className={styles.ctaIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </a>
      </div>
    </section>
  );
}
