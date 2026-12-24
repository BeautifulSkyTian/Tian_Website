"use client";

import Image from "next/image";
import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { useFormStatus } from "react-dom";
import { logout } from "./session";

type Phase = "idle" | "pending" | "complete" | "saving";
const Navigation = createContext<{
  begin: (message?: string, path?: string) => void;
  finish: (ok: boolean) => void;
  saving: () => void;
  dirty: (value: boolean) => void;
  leave: () => boolean;
}>({
  begin: () => {},
  finish: () => {},
  saving: () => {},
  dirty: () => {},
  leave: () => true,
});

export function Mascot({ phase, message }: { phase: Phase; message: string }) {
  return (
    <div
      className="cms-loader"
      data-phase={phase}
      role="status"
      aria-live="polite"
    >
      <div className="cms-progress">
        <p>{message}</p>
        <div className="track" aria-hidden="true">
          <div className="cms-fill">
            <span className="marker">
              <Image
                className="right"
                src="/mascot-push-right.webp"
                width={84}
                height={56}
                alt=""
                unoptimized
                loading="eager"
              />
              <Image
                className="idle"
                src="/mascot-idle.webp"
                width={48}
                height={60}
                alt=""
                unoptimized
                loading="eager"
              />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// Keep one overlay mounted across the sign-in action, streamed route fallback
// and destination. Only a successfully rendered page can finish the fill.
export function AdminTransitions({ children }: { children: React.ReactNode }) {
  const dirty = useRef(false);
  const destination = useRef<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("Opening workspace…");
  const navigation = useMemo(
    () => ({
      begin(text?: string, path?: string) {
        if (path) destination.current = path;
        if (text) setMessage(text);
        setPhase((old) => (!text && old === "saving" ? "saving" : "pending"));
      },
      finish(ok: boolean) {
        const ready =
          ok &&
          (!destination.current || destination.current === location.pathname);
        destination.current = null;
        if (!ready) setMessage("Opening workspace…");
        setPhase((old) =>
          ready && (old === "pending" || old === "complete")
            ? "complete"
            : "idle",
        );
      },
      saving() {
        setPhase("saving");
      },
      dirty(value: boolean) {
        dirty.current = value;
      },
      leave() {
        return (
          !dirty.current || window.confirm("Discard your unsaved changes?")
        );
      },
    }),
    [],
  );
  useEffect(() => {
    if (phase === "idle") return;
    const cancel = () => navigation.finish(false);
    const timer = window.setTimeout(cancel, phase === "complete" ? 200 : 45000);
    window.addEventListener("popstate", cancel, true);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", cancel, true);
    };
  }, [phase, navigation]);
  return (
    <Navigation.Provider value={navigation}>
      <div className="cms-shell" data-operation={phase}>
        <div inert={phase === "pending"}>{children}</div>
        <Mascot phase={phase} message={message} />
      </div>
    </Navigation.Provider>
  );
}

export function useLeaveGuard(dirty: boolean) {
  const navigation = useContext(Navigation);
  useLayoutEffect(() => {
    navigation.dirty(dirty);
    if (!dirty) return;
    const url = location.href;

    const state = history.state;
    // A same-document Back/Forward does not fire beforeunload or Link.onNavigate.
    const historyNavigation = (window as Window & { navigation?: EventTarget })
      .navigation;
    let approved = false;
    function traverse(event: Event) {
      const move = event as Event & {
        navigationType: string;
        destination: { sameDocument: boolean; url: string };
      };
      if (
        move.navigationType !== "traverse" ||
        !move.destination.sameDocument ||
        move.destination.url === url ||
        !event.cancelable
      )
        return;
      approved = navigation.leave();
      if (!approved) event.preventDefault();
    }
    historyNavigation?.addEventListener("navigate", traverse);
    function guard(event: PopStateEvent) {
      if (approved) {
        approved = false;
        return;
      }
      if (location.href === url || navigation.leave()) return;
      event.stopImmediatePropagation();
      history.pushState(state, "", url);
    }
    window.addEventListener("popstate", guard, { capture: true });
    return () => {
      historyNavigation?.removeEventListener("navigate", traverse);
      navigation.dirty(false);
      window.removeEventListener("popstate", guard, true);
    };
  }, [dirty, navigation]);
  return navigation.saving;
}

export function AdminLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
}) {
  const navigation = useContext(Navigation);
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        if (!navigation.leave()) {
          event.preventDefault();
          return;
        }
        if (href !== location.pathname && href.startsWith("/admin"))
          navigation.begin(
            href.endsWith("/content")
              ? "Opening documentation…"
              : /\/(edit|new)$/.test(href)
                ? "Opening editor…"
                : href === "/admin"
                  ? "Opening dashboard…"
                  : "Opening workspace…",
            href,
          );
      }}
    />
  );
}

export function LoginButton() {
  const { pending } = useFormStatus();
  const navigation = useContext(Navigation);
  useLayoutEffect(() => {
    if (pending) navigation.begin("Signing in…", "/admin");
    else if (location.pathname === "/admin/login") navigation.finish(false);
  }, [pending, navigation]);
  return (
    <button disabled={pending} className="primary">
      {pending ? "Signing in…" : "Sign in"}
    </button>
  );
}

export function SignOut() {
  const navigation = useContext(Navigation);
  return (
    <form
      action={logout}
      onSubmit={(e) => {
        if (!navigation.leave()) e.preventDefault();
      }}
    >
      <button>Sign out</button>
    </form>
  );
}

export function PendingRoute() {
  const navigation = useContext(Navigation);
  useLayoutEffect(() => {
    navigation.begin();
  }, [navigation]);
  return <span className="cms-wait" hidden />;
}

export function Outcome({ ok }: { ok: boolean }) {
  const navigation = useContext(Navigation);
  useLayoutEffect(() => navigation.finish(ok), [navigation, ok]);
  return null;
}
