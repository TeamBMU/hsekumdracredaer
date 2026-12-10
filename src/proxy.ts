import type { NextRequest } from "next/server";
import { guardSession } from "@/lib/supabase/supabaseProxy";

/** Login is needed for the whole site (Next.js runs this before each page) */
export function proxy(request: NextRequest) {
  return guardSession(request);
}

export const config = {
  // everything except Next.js' own files and the logo / sample images in public/images
  matcher: ["/((?!_next/static|_next/image|images/|favicon.ico).*)"],
};
