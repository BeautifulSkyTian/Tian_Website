import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ApiError } from "./api";
import { authConfig } from "./auth-config";

export async function authClient() {
  const jar = await cookies();
  const config = authConfig();
  if (!config)
    throw new ApiError(
      503,
      { message: "Sign-in is not configured." },
      "invalid_configuration",
    );
  return createServerClient(config.url, config.key, {
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          for (const { name, value, options } of values)
            jar.set(name, value, options);
        } catch {
          // Server components cannot write cookies. The proxy handles refresh there.
        }
      },
    },
  });
}

export async function adminToken() {
  const client = await authClient();
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session) throw new ApiError(401, { message: "Sign in to continue." });
  const jwt = session.access_token;
  // getSession supplies only the token. getClaims verifies its signature using
  // the project's cached JWKS and falls back to Auth when necessary.
  const { data, error } = await client.auth.getClaims(jwt);
  const claims = data?.claims;
  const issuer = authConfig()?.url + "/auth/v1";
  if (
    error ||
    !claims ||
    data.header.alg !== "ES256" ||
    !data.header.kid ||
    !Number.isSafeInteger(claims.exp) ||
    claims.exp <= Date.now() / 1000 ||
    claims.iss !== issuer ||
    claims.aud !== "authenticated" ||
    claims.role !== "authenticated" ||
    claims.is_anonymous === true ||
    typeof claims.sub !== "string" ||
    !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(claims.sub)
  ) {
    console.warn("admin_auth", {
      stage: "claims",
      reason: "invalid_or_expired_jwt",
    });
    throw new ApiError(401, { message: "Sign in again." });
  }
  // Every protected FastAPI endpoint checks current membership before use.
  return jwt;
}

export async function protect() {
  try {
    return await adminToken();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/admin/login");
    if (e instanceof ApiError && e.status === 403)
      redirect("/admin/login?error=forbidden");
    redirect("/admin/login?error=offline");
  }
}
