import Image from "next/image";
import styles from "./LandingFooter.module.css";

const LINKS = [
  { href: "#scan", label: "Scan a card" },
  { href: "#industries", label: "Your connections" },
  { href: "#top", label: "Back to top" },
];

export default function LandingFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className={styles.footer}>
      {/* Decorative slanted bars, as in the hero */}
      <div className={styles.bars} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      <div className={styles.inner}>
        <div className={styles.brand}>
          <Image
            src="/images/bmu-logo-light.webp"
            alt="BMU Marketing"
            width={1200}
            height={530}
            sizes="130px"
            className={styles.logo}
          />
          <p className={styles.tagline}>Where every handshake becomes a connection.</p>
        </div>

        <nav aria-label="Footer">
          <ul className={styles.links}>
            {LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={styles.link}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className={styles.bottom}>
        <p>© {year} BMU Marketing. All rights reserved.</p>
        <p className={styles.internal}>Card Scanner · For the BMU team</p>
      </div>
    </footer>
  );
}
