import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { login, logout } from "../app/admin/session";
import { change, upload } from "../app/admin/actions";
import { protect } from "../lib/auth";
import { api } from "../lib/api";

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  getClaims: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [] }),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error("redirect " + url);
  },
}));

const id = "d43b38cb-74eb-4348-a086-f62e1e831803";
const fetchMock = vi.fn();
const warn = vi.fn();
const session = { access_token: "test-session" };
const base = "https://api.example.invalid/api/";
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(warn);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://database.example.invalid");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture");
  vi.stubEnv("FASTAPI_BASE_URL", base.slice(0, -5));
  vi.stubGlobal("fetch", fetchMock);
  auth.signInWithPassword.mockResolvedValue({ data: { session } });
  auth.getSession.mockResolvedValue({ data: { session } });
  auth.getClaims.mockResolvedValue({
    data: {
      header: { alg: "ES256", kid: "fixture" },
      claims: {
        sub: id,
        exp: Math.floor(Date.now() / 1000) + 3600,
        role: "authenticated",
        aud: "authenticated",
        iss: "https://database.example.invalid/auth/v1",
      },
    },
  });
  auth.signOut.mockResolvedValue({ error: null });
  fetchMock.mockImplementation(async () => Response.json({ id }));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  [
    "NEXT_PUBLIC_SUPABASE_URL",
    "https://demo.supabase.cohttps://demo.supabase.co",
  ],
  ["NEXT_PUBLIC_SUPABASE_URL", "https://demo.supabase.co/auth/v1"],
  ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "invalid"],
  ["NEXT_PUBLIC_SUPABASE_URL", ""],
])("rejects broken %s before sending credentials", async (name, value) => {
  vi.stubEnv(name, value);
  await expect(login(new FormData())).rejects.toThrow(
    "/admin/login?error=offline",
  );
  expect(auth.signInWithPassword).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith("admin_auth", {
    stage: "supabase",
    reason: "invalid_configuration",
  });
});

it.each([
  [400, "invalid_credentials", "invalid_credentials", "credentials"],
  [401, "invalid_api_key", "invalid_configuration", "offline"],
  [429, "over_request_rate_limit", "rate_limited", "limited"],
  [500, "internal_error", "auth_unavailable", "offline"],
  [0, "network", "auth_unavailable", "offline"],
  [400, "email_not_confirmed", "account_restricted", "credentials"],
])(
  "classifies provider error %s %s without logging details",
  async (status, code, reason, message) => {
    auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: { status, code, message: "private provider message" },
    });
    await expect(login(new FormData())).rejects.toThrow(
      "/admin/login?error=" + message,
    );
    expect(warn.mock.calls).toEqual([
      ["admin_auth", { stage: "supabase", reason }],
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

it.each([
  [401, "invalid_or_expired_jwt", "session"],
  [403, "not_admin", "forbidden"],
  [429, "rate_limited", "limited"],
  [503, "backend_unavailable", "backend"],
])(
  "classifies admin check %s even if cleanup fails",
  async (status, reason, message) => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status }));
    auth.signOut.mockRejectedValueOnce(new Error("private provider message"));
    await expect(login(new FormData())).rejects.toThrow(
      "/admin/login?error=" + message,
    );
    expect(warn.mock.calls).toEqual([
      ["admin_auth", { stage: "admin/me", reason, status }],
      ["admin_auth", { stage: "cleanup", reason: "sign_out_failed" }],
    ]);
  },
);

it("keeps credentials and thrown provider errors out of logs", async () => {
  const form = new FormData();
  form.set("email", "private@example.invalid");
  form.set("password", "private-input");
  auth.signInWithPassword.mockRejectedValueOnce(
    new Error("private-input test-session"),
  );
  await expect(login(form)).rejects.toThrow("/admin/login?error=offline");
  expect(warn.mock.calls).toEqual([
    ["admin_auth", { stage: "supabase", reason: "auth_unavailable" }],
  ]);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("reports an empty provider response without blaming the password", async () => {
  auth.signInWithPassword.mockResolvedValueOnce({
    data: { session: null },
    error: null,
  });
  await expect(login(new FormData())).rejects.toThrow(
    "/admin/login?error=offline",
  );
  expect(warn).toHaveBeenCalledWith("admin_auth", {
    stage: "supabase",
    reason: "missing_session",
  });
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each(["invalid_configuration", "backend_connection_failed"])(
  "reports %s during admin verification",
  async (reason) => {
    if (reason === "invalid_configuration") vi.stubEnv("FASTAPI_BASE_URL", "");
    else fetchMock.mockRejectedValueOnce(new Error("private upstream details"));
    await expect(login(new FormData())).rejects.toThrow(
      "/admin/login?error=backend",
    );
    expect(warn.mock.calls).toEqual([
      ["admin_auth", { stage: "admin/me", reason, status: 503 }],
    ]);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  },
);

it("reports sign-out errors without exposing provider details", async () => {
  auth.signOut.mockResolvedValueOnce({
    error: new Error("private upstream details"),
  });
  await expect(logout()).rejects.toThrow("/admin/login?error=logout");
  expect(warn.mock.calls).toEqual([
    ["admin_auth", { stage: "logout", reason: "sign_out_failed" }],
  ]);
});

it("checks the admin identity on sign-in, then signs out locally", async () => {
  const form = new FormData();
  form.set("email", "test@example.invalid");
  form.set("password", "test-only");
  await expect(login(form)).rejects.toThrow(/^redirect \/admin$/);
  expect(auth.signInWithPassword).toHaveBeenCalledWith({
    email: "test@example.invalid",
    password: "test-only",
  });
  expect(fetchMock.mock.calls[0][0]).toBe(base + "admin/me");
  await expect(logout()).rejects.toThrow("redirect /admin/login");
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("clears a valid but unauthorized session", async () => {
  fetchMock.mockResolvedValueOnce(
    Response.json({ code: "http_403", message: "Denied" }, { status: 403 }),
  );
  await expect(login(new FormData())).rejects.toThrow(
    "redirect /admin/login?error=forbidden",
  );
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});

it("redirects an expired session and blocks mutations before forwarding", async () => {
  auth.getClaims.mockResolvedValue({
    data: null,
    error: { message: "expired" },
  });
  await expect(protect()).rejects.toThrow("redirect /admin/login");
  expect(warn).toHaveBeenCalledWith("admin_auth", {
    stage: "claims",
    reason: "invalid_or_expired_jwt",
  });
  expect(
    await change("projects", "publish", id, { revision: 2 }),
  ).toHaveProperty("message");
  expect(await upload(new FormData())).toHaveProperty("message");
  expect(fetchMock).not.toHaveBeenCalled();
});

it.each([
  { iss: "https://wrong.invalid" },
  { aud: "wrong" },
  { sub: "bad-id" },
  { role: "anon" },
  { exp: 1 },
  { is_anonymous: true },
])("rejects invalid claims %o", async (changeClaims) => {
  const valid = await auth.getClaims();
  auth.getClaims.mockResolvedValueOnce({
    data: { ...valid.data, claims: { ...valid.data.claims, ...changeClaims } },
  });
  expect(
    await change("projects", "archive", id, { revision: 2 }),
  ).toHaveProperty("message");
  expect(fetchMock).not.toHaveBeenCalled();
});

it("sends authenticated edits and uploads without leaking a session to public reads", async () => {
  await change("projects", "draft", id, { revision: 2, title: "Edit" });
  const data = new FormData();
  data.set("file", new File(["fixture"], "image.png", { type: "image/png" }));
  await upload(data);
  await api("projects");
  const calls = fetchMock.mock.calls;
  expect(calls.map(([url]) => url.slice(base.length))).toEqual([
    "admin/projects/" + id + "/draft",
    "admin/media",
    "projects",
  ]);
  expect(auth.getClaims).toHaveBeenCalledWith(session.access_token);
  for (const [, options] of calls.slice(0, 2)) {
    expect(options.headers.get("Authorization")).toBe("Bearer test-session");
    expect(options.cache).toBe("no-store");
  }
  expect(calls[0][1].method).toBe("PATCH");
  expect(calls[1][1].body.get("file").name).toBe("image.png");
  expect(calls[2][1].headers.has("Authorization")).toBe(false);
});
