import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { nextPage } from "@/lib/nextPage";

const SETUP_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DLMI Spare Parts</title></head>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:15vh auto;padding:0 24px;color:#1f2937">
<h1 style="font-size:20px">DLMI Spare Parts is not connected to its database yet</h1>
<p>Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in the Vercel project settings, then redeploy.</p>
</body></html>`;

export async function middleware(request: NextRequest) {
  // the practice stock count has sample data only: no sign-in and no database
  if (request.nextUrl.pathname.startsWith("/try/")) return NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseKey) {
    return new NextResponse(SETUP_PAGE, {
      status: 503,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    supabaseUrl,
    supabaseKey,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getClaims verifies the JWT locally against the project's cached public key (ES256) and only calls Supabase when
  // the token needs refreshing, instead of a network round trip to the auth server on every page load like getUser.
  let user: string | null = null;
  try {
    const { data } = await supabase.auth.getClaims();
    user = data?.claims?.sub ?? null;
  } catch (error) {
    console.error("middleware: Supabase auth check failed", error);
  }
  const isLogin = request.nextUrl.pathname.startsWith("/login");

  if (!user && !isLogin) {
    // back to the scanned label or shared link after signing in
    const wanted = request.nextUrl.pathname + request.nextUrl.search;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (wanted !== "/") url.searchParams.set("next", wanted);
    return NextResponse.redirect(url);
  }
  if (user && isLogin) {
    return NextResponse.redirect(new URL(nextPage(request.nextUrl.searchParams.get("next")), request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|sw.js|.*\\.(?:png|jpg|webp|svg)$).*)"],
};
