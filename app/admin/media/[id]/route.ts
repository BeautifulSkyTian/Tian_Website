import { adminToken } from "../../../../lib/auth";
import { ApiError, imageResponse } from "../../../../lib/api";

export async function GET(
  _: Request,
  { params }: RouteContext<"/admin/media/[id]">,
) {
  try {
    return await imageResponse((await params).id, await adminToken());
  } catch (e) {
    return new Response(null, {
      status: e instanceof ApiError ? e.status : 503,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
}
