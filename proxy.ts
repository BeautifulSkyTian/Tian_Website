import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let response = NextResponse.next({ request });
  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookieOptions: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values, headers) {
          for (const c of values) request.cookies.set(c.name, c.value);
          response = NextResponse.next({ request });
          for (const c of values)
            response.cookies.set(c.name, c.value, c.options);
          for (const [name, value] of Object.entries(headers))
            response.headers.set(name, value);
        },
      },
    });
    // Refresh expiring cookies only. No identity or permission decisions here.
    // Each protected page, action and media route verifies claims in lib/auth.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    // Preserve a real HTTP redirect before the protected route starts streaming.
    const path = request.nextUrl.pathname;
    if (
      !session &&
      request.method === "GET" &&
      path !== "/admin/login" &&
      !path.startsWith("/admin/media/")
    ) {
      const login = NextResponse.redirect(new URL("/admin/login", request.url));
      for (const cookie of response.cookies.getAll()) login.cookies.set(cookie);
      response = login;
    }
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
export const config = { matcher: ["/admin/:path*"] };
