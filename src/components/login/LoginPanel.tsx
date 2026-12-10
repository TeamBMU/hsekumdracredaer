import Image from "next/image";
import LoginForm from "./LoginForm";
import styles from "./LoginPanel.module.css";

/** Login screen: logo, heading and form in the middle of the page */
export default function LoginPanel() {
  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="login-title">
        <Image
          src="/images/bmu-logo-light.webp"
          alt="BMU Marketing"
          width={1200}
          height={530}
          sizes="140px"
          className={styles.logo}
          preload
        />
        <p className={styles.product}>Card Scanner</p>
        <h1 id="login-title" className={styles.title}>
          Log in
        </h1>
        <LoginForm />
        <p className={styles.help}>Need an account or forgot your password? Ask your admin.</p>
      </section>
    </main>
  );
}
