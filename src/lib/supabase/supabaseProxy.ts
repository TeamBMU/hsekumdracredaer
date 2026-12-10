import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const LOGIN_PATH = "/login";

/**
 * Runs before every page: keeps the login session fresh and sends anyone
 * who is not logged in to the login page.
 *
 * This is only the first gate - pages also call getCurrentUser() themselves.
 * The login page (not this file) sends logged-in users home, so a removed
 * account can never bounce between the two.
 */
export async function guardSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          // pass refreshed cookies to the page being opened...
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          // ...and back to the browser (the headers stop them being cached)
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // Checks the token's signature (never trust getSession() here)
  const { data } = await supabase.auth.getClaims();

  if (data?.claims || request.nextUrl.pathname === LOGIN_PATH) return response;

  const loginUrl = request.nextUrl.clone();
  loginUrl.pathname = LOGIN_PATH;
  loginUrl.search = "";
  const redirectResponse = NextResponse.redirect(loginUrl);
  // keep cookie changes, e.g. clearing an expired session
  response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
  redirectResponse.headers.set("Cache-Control", "private, no-store");
  return redirectResponse;
}
