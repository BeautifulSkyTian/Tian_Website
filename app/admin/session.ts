"use server";

import { redirect } from "next/navigation";
import { authClient } from "../../lib/auth";
import { api, ApiError } from "../../lib/api";

export async function login(data: FormData) {
  let failure = "";
  try {
    const client = await authClient();
    const auth = await client.auth.signInWithPassword({
      email: String(data.get("email")).trim(),
      password: String(data.get("password")),
    });
    if (!auth.data.session) failure = "credentials";
    else {
      try {
        await api("admin/me", auth.data.session.access_token);
      } catch (error) {
        await client.auth.signOut({ scope: "local" });
        failure =
          error instanceof ApiError && error.status === 403
            ? "forbidden"
            : "offline";
      }
    }
  } catch {
    failure = "offline";
  }
  redirect(failure ? "/admin/login?error=" + failure : "/admin");
}

export async function logout() {
  const client = await authClient();
  const { error } = await client.auth.signOut({ scope: "local" });
  redirect(error ? "/admin/login?error=logout" : "/admin/login");
}
