import { change } from "./actions";
import type { Kind, Failure } from "../../lib/types";

// Only track new uploads from this editor. Existing library items belong to the user.
export type Uploads = Map<string, "ready" | "archived">;

export async function saveDraft(
  kind: Kind,
  id: string | undefined,
  payload: Record<string, unknown>,
  uploads: Uploads,
) {
  const selected = (asset: string) =>
    payload.thumbnail_asset_id === asset ||
    payload.logo_asset_id === asset ||
    (typeof payload.content_markdown === "string" &&
      payload.content_markdown.includes(asset));

  async function move(asset: string, action: "archive" | "restore") {
    try {
      const result = await change("media", action, asset, {});
      if ("message" in result) return false;
      uploads.set(asset, action === "archive" ? "archived" : "ready");
      return true;
    } catch {
      return false;
    }
  }

  async function submit(): Promise<{ id: string } | Failure> {
    for (const [asset, state] of uploads) {
      if (
        state === "archived" &&
        selected(asset) &&
        !(await move(asset, "restore"))
      )
        return {
          message:
            "Could not restore a new image. Check Archive or choose another image.",
        };
    }
    try {
      return await change(kind, id ? "draft" : "create", id || "", payload);
    } catch {
      return {
        message: "Save interrupted. Check the saved draft before retrying.",
      };
    }
  }

  const result = await submit();
  const failed = "message" in result;
  let incomplete = false;
  // The database refuses to archive referenced assets, even after a lost save response.
  for (const [asset, state] of uploads) {
    if (
      state === "ready" &&
      (failed || !selected(asset)) &&
      !(await move(asset, "archive"))
    )
      incomplete = true;
  }
  if (failed) {
    const note = incomplete
      ? " Check Media for unattached uploads."
      : uploads.size
        ? " New uploads are in Archive and will be restored if needed on retry."
        : "";
    return { ...result, message: result.message + note };
  }
  return { ...result, incomplete };
}
