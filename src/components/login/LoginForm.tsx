"use client";

import { useActionState, useState } from "react";
import { login, type LoginState } from "@/app/actions/authActions";
import { IconEye, IconEyeOff } from "@/components/common/CommonIcons";
import styles from "./LoginForm.module.css";

const INITIAL_STATE: LoginState = { email: "", error: null };

export default function LoginForm() {
  const [state, formAction, pending] = useActionState(login, INITIAL_STATE);
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className={styles.form}>
      <div className={styles.field}>
        <label htmlFor="login-email" className={styles.label}>
          Email
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          className={styles.input}
          defaultValue={state.email}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="login-password" className={styles.label}>
          Password
        </label>
        <div className={styles.passwordBox}>
          <input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            className={`${styles.input} ${styles.passwordInput}`}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            required
          />
          <button
            type="button"
            className={styles.showButton}
            onClick={() => setShowPassword((shown) => !shown)}
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <IconEyeOff /> : <IconEye />}
          </button>
        </div>
      </div>

      {state.error && !pending && (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      )}

      <button type="submit" className={styles.submit} disabled={pending}>
        {pending ? "Logging in..." : "Log in"}
      </button>
    </form>
  );
}
