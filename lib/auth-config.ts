// The hosted project URL must be an origin. A pasted second URL can
// parse as a valid URL with the wrong host and a nonempty path.
export function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !/^sb_publishable_[\w-]+$/.test(key)) return null;
  if (!URL.canParse(url)) return null;
  const { origin, protocol, hostname } = new URL(url);
  const local = ["localhost", "127.0.0.1"].includes(hostname);
  if (
    (protocol !== "https:" && !(local && protocol === "http:")) ||
    url.replace(/\/$/, "") !== origin
  )
    return null;
  return { url: origin, key };
}
