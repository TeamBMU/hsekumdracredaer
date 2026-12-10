import "server-only";
import { cache } from "react";
import { createSupabaseServerClient } from "./supabaseServer";

/** The logged-in user, confirmed with Supabase, or null. Checked once per request. */
export const getCurrentUser = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
});
