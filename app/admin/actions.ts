"use server";

import { adminToken } from "../../lib/auth";
import { api, ApiError } from "../../lib/api";
import type { Failure } from "../../lib/types";

type Result = { id: string } | Failure;

function failure(error: unknown): Failure {
  if (error instanceof ApiError) return error.details;
  return { message: "Request failed. Refresh to check the current state." };
}

export async function change(
  resource: string,
  action: string,
  id: string,
  data: Record<string, unknown>,
): Promise<Result> {
  try {
    const token = await adminToken();
    if (
      !["projects", "experiences", "media"].includes(resource) ||
      ![
        "create",
        "draft",
        "publish",
        "unpublish",
        "archive",
        "restore",
        "delete",
      ].includes(action) ||
      (action !== "create" && !/^[a-f0-9-]{36}$/.test(id))
    )
      return { message: "Invalid request." };
    const path =
      "admin/" +
      resource +
      (action === "create"
        ? ""
        : "/" + id + (action === "delete" ? "" : "/" + action));
    return await api<{ id: string }>(path, token, {
      method:
        action === "delete" ? "DELETE" : action === "draft" ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  } catch (error) {
    return failure(error);
  }
}

export async function upload(form: FormData): Promise<Result> {
  try {
    const token = await adminToken();
    const file = form.get("file");
    if (!(file instanceof File) || file.size > 3145728)
      return { message: "Select a file up to 3 MiB." };
    const body = new FormData();
    body.set("file", file);
    return await api<{ id: string }>("admin/media", token, {
      method: "POST",
      body,
    });
  } catch (error) {
    return failure(error);
  }
}
