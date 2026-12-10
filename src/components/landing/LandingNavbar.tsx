import Image from "next/image";
import Link from "next/link";
import { logout } from "@/app/actions/authActions";
import { IconLogout } from "@/components/common/CommonIcons";
import styles from "./LandingNavbar.module.css";

export default function LandingNavbar() {
  return (
    <header className={styles.navbar}>
      <nav className={styles.inner} aria-label="Main">
        <Link href="/" className={styles.brand} aria-label="BMU Card Scanner - home">
          <Image
            src="/images/bmu-logo-light.webp"
            alt="BMU Marketing"
            width={1200}
            height={530}
            sizes="(min-width: 768px) 110px, 90px"
            className={styles.logo}
            preload
          />
          <span className={styles.divider} aria-hidden="true" />
          <span className={styles.product}>Card Scanner</span>
        </Link>

        <div className={styles.actions}>
          <a href="#scan" className={styles.scanLink}>
            <svg
              className={styles.scanIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span>Scan</span>
          </a>
          <form action={logout}>
            <button type="submit" className={styles.logout} aria-label="Log out" title="Log out">
              <IconLogout width={18} height={18} />
              <span className={styles.logoutText}>Log out</span>
            </button>
          </form>
        </div>
      </nav>
    </header>
  );
}
