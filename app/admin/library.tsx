"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { Asset } from "../../lib/types";
import { upload } from "./actions";

export function Library({
  assets,
  choose,
  onUploaded,
  inline,
  busy,
  setBusy,
}: {
  assets: Asset[];
  onUploaded: (id: string) => void;
  choose: (id: string) => void;
  inline: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [file, setFile] = useState<File>();
  const [message, setMessage] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [preview, setPreview] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function send() {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      const result = await upload(form);
      if ("message" in result) {
        setMessage(result.message);
        return;
      }
      setAdded((old) => [result.id, ...old]);
      onUploaded(result.id);
      choose(result.id);
      setFile(undefined);
      setPreview("");
      setMessage("Uploaded to Media. Save the draft to attach this image.");
    } catch {
      setMessage("Upload interrupted. Check Media before retrying.");
    } finally {
      setBusy(false);
    }
  }
  const ids = Array.from(
    new Set([
      ...added,
      ...assets
        .filter((a) => a.state === "ready" && !a.archived_at)
        .map((a) => a.id),
    ]),
  );
  return (
    <div className="library">
      <label>
        {inline ? "Insert image" : "Choose a cover or logo"} · PNG, JPEG or WebP
        up to 3 MiB
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            const invalid =
              f &&
              (f.size > 3145728 ||
                !["image/jpeg", "image/png", "image/webp"].includes(f.type));
            setMessage(invalid ? "Choose a supported image up to 3 MiB." : "");
            setPreview(!invalid && f ? URL.createObjectURL(f) : "");
            setFile(invalid ? undefined : f);
          }}
        />
      </label>
      {file && (
        <div className="row">
          {preview && (
            <Image
              width={160}
              height={100}
              src={preview}
              alt="Selected image"
              unoptimized
            />
          )}
          <button type="button" disabled={busy} onClick={send}>
            {busy ? "Uploading…" : "Upload and use"}
          </button>
        </div>
      )}
      <p role="status">{message}</p>
      {!!ids.length && (
        <details>
          <summary>Use an existing image ({ids.length})</summary>
          <div className="row">
            {ids.map((id) => (
              <button
                type="button"
                key={id}
                disabled={busy}
                onClick={() => choose(id)}
              >
                <Image
                  width={90}
                  height={64}
                  unoptimized
                  src={"/admin/media/" + id}
                  alt={"Use image " + id.slice(0, 8)}
                />
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
