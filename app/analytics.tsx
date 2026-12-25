"use client";

import { useEffect, useRef } from "react";
import { resumeUrl } from "./content";

function send(type: "view" | "resume", page: string) {
  try {
    void fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "origin",
      redirect: "error",
      keepalive: true,
      body: JSON.stringify({ type, page, id: crypto.randomUUID() }),
    }).catch(() => {});
  } catch {
    // Unsupported browser or blocked collection. Never interrupt a visit.
  }
}

export function Analytics({ page }: { page: string }) {
  const viewed = useRef<string | null>(null);
  useEffect(() => {
    function visible() {
      if (document.visibilityState === "visible" && viewed.current !== page) {
        viewed.current = page;
        send("view", page);
      }
    }
    function click(event: MouseEvent) {
      if (
        document.visibilityState === "visible" &&
        event.target instanceof Element &&
        event.target.closest("a")?.getAttribute("href") === resumeUrl
      )
        send("resume", page);
    }
    visible();
    document.addEventListener("visibilitychange", visible);
    if (page === "/") document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      document.removeEventListener("click", click, true);
    };
  }, [page]);
  return (
    <small className="analytics-notice">
      To understand interest in this portfolio, I count page views and résumé
      clicks without visitor IDs. Counts are kept for 90 days. Random event IDs
      expire within two hours.
    </small>
  );
}
