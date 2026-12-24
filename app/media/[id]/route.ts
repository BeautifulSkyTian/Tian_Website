import { imageResponse } from "../../../lib/api";

export async function GET(_: Request, { params }: RouteContext<"/media/[id]">) {
  return imageResponse((await params).id);
}
