import type { Metadata } from "next";
import { redirect } from "next/navigation";
import LoginPanel from "@/components/login/LoginPanel";
import { getCurrentUser } from "@/lib/supabase/supabaseUser";

export const metadata: Metadata = { title: "Log in - BMU Card Scanner" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return <LoginPanel />;
}
