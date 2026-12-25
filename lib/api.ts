import "server-only";
import type { Failure } from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    public details: Failure,
    public reason?: "invalid_configuration" | "backend_connection_failed",
  ) {
    super(details.message);
  }
}

export async function request(
  path: string,
  token?: string,
  init: RequestInit = {},
) {
  const base = process.env.FASTAPI_BASE_URL;
  if (
    !base ||
    (process.env.NODE_ENV === "production" &&
      !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(base))
  )
    throw new ApiError(
      503,
      { message: "API is not configured." },
      "invalid_configuration",
    );
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", "Bearer " + token);
  let response: Response;
  try {
    response = await fetch(base.replace(/\/$/, "") + "/api/" + path, {
      ...init,
      headers,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new ApiError(
      503,
      { message: "Service unavailable. Refresh to check saved changes." },
      "backend_connection_failed",
    );
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      error?.code && error.message
        ? { message: error.message, fields: error.fields }
        : { message: "Could not complete this request." },
    );
  }
  return response;
}

export async function api<T>(
  path: string,
  token?: string,
  init?: RequestInit,
): Promise<T> {
  return (await request(path, token, init)).json();
}

export async function imageResponse(id: string, token?: string) {
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (!/^[a-f0-9-]{36}$/.test(id))
    return new Response(null, { status: 404, headers });
  try {
    const r = await request((token ? "admin/" : "") + "media/" + id, token);
    return new Response(r.body, {
      headers: { ...headers, "Content-Type": "image/webp" },
    });
  } catch (e) {
    return new Response(null, {
      status: e instanceof ApiError ? e.status : 502,
      headers,
    });
  }
}
