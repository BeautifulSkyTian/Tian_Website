import { afterEach, expect, it, vi } from "vitest";
import { POST } from "../app/api/analytics/route";

vi.mock("server-only", () => ({}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("validates public observations and forwards only event fields with dedicated authentication", async () => {
  const origin = "https://site.invalid";
  const key = "k".repeat(43);
  const event = {
    type: "view",
    page: "/projects/example",
    id: crypto.randomUUID(),
  };
  function submit(value: object, headers: Record<string, string> = {}) {
    const body = JSON.stringify(value);
    return POST(
      new Request(origin + "/api/analytics", {
        method: "POST",
        body,
        headers: {
          origin,
          "content-length": String(Buffer.byteLength(body)),
          "content-type": "application/json",
          cookie: "secret",
          authorization: "Bearer private",
          ...headers,
        },
      }),
    );
  }
  const upstream = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(null, { status: 202 }),
  );
  vi.stubGlobal("fetch", upstream);
  vi.stubEnv("FASTAPI_BASE_URL", "https://api.invalid");
  vi.stubEnv("ANALYTICS_ENABLED", "false");
  expect((await submit(event)).status).toBe(404);
  vi.stubEnv("ANALYTICS_ENABLED", "true");
  vi.stubEnv("ANALYTICS_INGEST_KEY", key);
  expect(
    (await submit(event, { origin: "https://other.invalid" })).status,
  ).toBe(403);
  expect((await submit(event, { "content-type": "text/plain" })).status).toBe(
    415,
  );
  expect((await submit(event, { "content-length": "2" })).status).toBe(413);
  expect((await submit({ large: "x".repeat(513) })).status).toBe(413);
  for (const bad of [
    { id: "bad" },
    { type: "resume" },
    { type: "custom" },
    { page: "/admin" },
    { page: "/?q=x" },
    { extra: "field" },
  ]) {
    expect((await submit({ ...event, ...bad })).status).toBe(422);
  }
  expect(upstream).not.toHaveBeenCalled();
  const response = await submit(event);
  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  const [url, init] = upstream.mock.calls[0];
  expect(url).toBe("https://api.invalid/api/analytics/events");
  expect(Object.fromEntries(new Headers(init.headers))).toEqual({
    "content-type": "application/json",
    "x-analytics-key": key,
  });
  expect(JSON.parse(String(init.body))).toEqual(event);
  for (let i = 0; i < 60; i++) await submit(event);
  expect((await submit(event)).status).toBe(429);
});
