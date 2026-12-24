import { AdminLink, Outcome } from "./transitions";

export default function Missing() {
  return (
    <main className="wrap cms">
      <Outcome ok={false} />
      <h1>Entry unavailable</h1>
      <AdminLink href="/admin">Return to dashboard</AdminLink>
    </main>
  );
}
