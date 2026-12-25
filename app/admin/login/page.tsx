import Link from "next/link";
import { LoginButton, Outcome } from "../transitions";
import { login } from "../session";

const messages: Record<string, string> = {
  offline: "The sign-in service is unavailable. Try again shortly.",
  limited: "Too many sign-in attempts. Wait a few minutes and try again.",
  session: "Your session could not be verified. Please sign in again.",
  backend: "The dashboard is unavailable. Try again shortly.",
  forbidden: "This account does not have administrator access.",
  credentials: "Check your sign-in details and try again.",
  logout: "Sign-out could not be confirmed. Please retry.",
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="cms login wrap">
      <Link prefetch={false} href="/">
        ← Tianqi Pan
      </Link>
      <form className="panel" action={login}>
        <h1>Admin sign in</h1>
        {error && Object.hasOwn(messages, error) && (
          <p role="alert">{messages[error]}</p>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="username" required />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </label>
        <LoginButton />
      </form>
      <Outcome ok={false} />
    </main>
  );
}
