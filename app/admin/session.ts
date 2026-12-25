"use server";

import { redirect } from "next/navigation";
import { authClient } from "../../lib/auth";
import { api, ApiError } from "../../lib/api";

function authFailure(error: unknown) {
  const e = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  } | null;
  const status = typeof e?.status === "number" ? e.status : undefined;
  const code = e?.code;
  // Only fixed categories go to the log. Provider messages can include
  // user input, request details, or credentials.
  if (status === 429 || code === "over_request_rate_limit")
    return ["rate_limited", "limited"] as const;
  if (
    (error instanceof ApiError && error.reason === "invalid_configuration") ||
    status === 401 ||
    code === "invalid_api_key" ||
    code === "email_provider_disabled" ||
    (typeof e?.message === "string" && /invalid api key/i.test(e.message))
  )
    return ["invalid_configuration", "offline"] as const;
  if (
    code === "invalid_credentials" ||
    (!code &&
      (e?.message === "Invalid login credentials" ||
        e?.message === "Invalid credentials"))
  )
    return ["invalid_credentials", "credentials"] as const;
  if (code === "email_not_confirmed" || code === "user_banned")
    return ["account_restricted", "credentials"] as const;
  return ["auth_unavailable", "offline"] as const;
}

function adminFailure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.reason) return [error.reason, "backend"] as const;
    if (error.status === 401)
      return ["invalid_or_expired_jwt", "session"] as const;
    if (error.status === 403) return ["not_admin", "forbidden"] as const;
    if (error.status === 429) return ["rate_limited", "limited"] as const;
  }
  return ["backend_unavailable", "backend"] as const;
}

async function signOut(
  stage: "cleanup" | "logout",
  client?: Awaited<ReturnType<typeof authClient>>,
) {
  try {
    const { error } = await (client ?? (await authClient())).auth.signOut({
      scope: "local",
    });
    if (!error) return true;
  } catch {
    // Never print the error or let cleanup obscure the original failure.
  }
  console.warn("admin_auth", { stage, reason: "sign_out_failed" });
  return false;
}

async function signIn(data: FormData) {
  let client;
  let session;
  try {
    client = await authClient();
    const auth = await client.auth.signInWithPassword({
      email: String(data.get("email") ?? "").trim(),
      password: String(data.get("password") ?? ""),
    });
    if (auth.error) throw auth.error;
    if (!auth.data.session) {
      console.warn("admin_auth", {
        stage: "supabase",
        reason: "missing_session",
      });
      return "offline";
    }
    session = auth.data.session;
  } catch (error) {
    const [reason, message] = authFailure(error);
    console.warn("admin_auth", { stage: "supabase", reason });
    return message;
  }

  try {
    await api("admin/me", session.access_token);
    return null;
  } catch (error) {
    const status = error instanceof ApiError ? error.status : undefined;
    const [reason, message] = adminFailure(error);
    console.warn("admin_auth", { stage: "admin/me", reason, status });
    await signOut("cleanup", client);
    return message;
  }
}

export async function login(data: FormData) {
  const failure = await signIn(data);
  redirect(failure ? "/admin/login?error=" + failure : "/admin");
}

export async function logout() {
  const success = await signOut("logout");
  redirect(success ? "/admin/login" : "/admin/login?error=logout");
}
