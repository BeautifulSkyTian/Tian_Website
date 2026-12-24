"use client";
import { Outcome } from "./transitions";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="wrap cms">
      <Outcome ok={false} />
      <h1>Couldn’t open this page</h1>
      <p role="alert">Check your connection and try again.</p>
      <button onClick={retry}>Try again</button>
    </main>
  );
}
