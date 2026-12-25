import { analyticsEnabled, ApiError, ingest } from "../../../lib/api";

let windowStart = 0;
let used = 0;
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const pageKey = /^\/(?:projects\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/;

function empty(status: number) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (!analyticsEnabled()) return empty(404);
  // Next may normalize loopback hosts or reconstruct a reverse proxy's internal URL.
  const origin = process.env.ANALYTICS_ORIGIN || new URL(request.url).origin;
  const host = request.headers.get("host");
  if (
    request.headers.get("origin") !== origin ||
    (host && origin !== "https://" + host && origin !== "http://" + host)
  )
    return empty(403);
  if (request.headers.get("content-type")?.toLowerCase() !== "application/json")
    return empty(415);
  const length = Number(request.headers.get("content-length"));
  if (!request.body || !Number.isInteger(length) || length < 1 || length > 512)
    return empty(413);
  const now = Date.now();
  if (now - windowStart >= 60000) {
    windowStart = now;
    used = 0;
  }
  if (used >= 60) return empty(429);
  used++;
  // Check the stream too, even when the declared length looks plausible.
  const reader = request.body.getReader();
  const bytes = new Uint8Array(length);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > length) {
        void reader.cancel().catch(() => {});
        return empty(413);
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    const data = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    const { id, type, page } = data;
    if (
      Object.keys(data).length !== 3 ||
      typeof id !== "string" ||
      !uuid.test(id) ||
      typeof page !== "string" ||
      page.length > 100 ||
      !pageKey.test(page) ||
      !(type === "view" || (type === "resume" && page === "/"))
    )
      return empty(422);
    await ingest({ id, type, page });
    return empty(204);
  } catch (error) {
    if (error instanceof ApiError)
      return empty([422, 429].includes(error.status) ? error.status : 503);
    return empty(400);
  }
}
