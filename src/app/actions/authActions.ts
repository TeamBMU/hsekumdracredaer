"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/supabaseServer";

export interface LoginState {
  /** Typed email, so it stays in the box after a failed try */
  email: string;
  error: string | null;
}

const loginSchema = z.object({
  email: z.string().trim().pipe(z.email()),
  // not trimmed: spaces can be part of a password
  password: z.string().min(1),
});

function loginErrorMessage(code: string | undefined, status: number | undefined) {
  if (code === "over_request_rate_limit" || status === 429) {
    return "Too many tries. Please wait a few minutes and try again.";
  }
  if (code === "invalid_credentials") return "Wrong email or password.";
  if (code === "email_not_confirmed") return "This account is not confirmed yet. Please ask your admin.";
  if (code === "user_banned") return "This account has been blocked. Please ask your admin.";
  return "Could not log in right now. Please check your internet and try again.";
}

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const typedEmail = String(formData.get("email") ?? "").trim();
  const parsed = loginSchema.safeParse({ email: typedEmail, password: formData.get("password") });
  if (!parsed.success) {
    return { email: typedEmail, error: "Please enter a valid email and your password." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { email: typedEmail, error: loginErrorMessage(error.code, error.status) };

  redirect("/");
}

/** Log out on this device only */
export async function logout() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
