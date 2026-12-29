import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { sessionClaimsOf } from "@/lib/auth/mfa";
import { sessionLevelFromClaims } from "@/lib/auth/mfa-gate";
import { isAuthOutage } from "@/lib/auth/unavailable-page";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IMPORTANT: Do not run code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very
  // hard to debug issues with users being randomly logged out.

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  // Supabase non risponde: user è null, ma non vuol dire «non ha fatto
  // l'accesso». Il proxy lo distingue.
  const outage = isAuthOutage(error);

  // Il JWT della sessione, che getUser ha appena fatto verificare a
  // Supabase: il proxy ne legge il livello (aal1/aal2) e i metodi di
  // accesso (amr, per il controllo della password in password-gate.ts)
  const claims = user ? await sessionClaimsOf(supabase) : null;
  const level = sessionLevelFromClaims(claims);

  return { supabaseResponse, user, level, claims, outage };
}
