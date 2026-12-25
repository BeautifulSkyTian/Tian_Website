"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmationDialog } from "./confirmation-dialog";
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
  editor: (dirty: boolean, busy: boolean) => void;
  guard: (resume: () => void) => boolean;
  blocked: () => boolean;
  historyGuard: (callback: ((event: PopStateEvent) => void) | null) => void;
}>({
  begin: () => {},
  finish: () => {},
  saving: () => {},
  editor: () => {},
  guard: () => false,
  blocked: () => false,
  historyGuard: () => {},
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
  const busy = useRef(false);
  const pending = useRef<(() => void) | null>(null);
  const historyGuard = useRef<((event: PopStateEvent) => void) | null>(null);
  // Install once, before the router's passive effect. An editor listener
  // registered later can be removed by a synchronous history restore.
  useLayoutEffect(() => {
    const guard = (event: PopStateEvent) => historyGuard.current?.(event);
    window.addEventListener("popstate", guard, true);
    return () => window.removeEventListener("popstate", guard, true);
  }, []);
  const [asking, setAsking] = useState(false);
  function decide(discard: boolean) {
    const resume = pending.current;
    pending.current = null;
    setAsking(false);
    if (discard && !busy.current) resume?.();
  }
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
      editor(value: boolean, working: boolean) {
        dirty.current = value;
        busy.current = working;
      },
      blocked() {
        return busy.current || !!pending.current;
      },
      historyGuard(callback: ((event: PopStateEvent) => void) | null) {
        historyGuard.current = callback;
      },
      guard(resume: () => void) {
        if (this.blocked()) return true;
        if (!dirty.current) return false;
        pending.current = resume;
        setAsking(true);
        return true;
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
        {asking && (
          <div className="cms" style={{ display: "contents" }}>
            <ConfirmationDialog
              title="Unsaved changes"
              description="You have unsaved changes to this draft. Leaving this page will discard them. Your last saved draft and published version will remain unchanged."
              severity="warning"
              cancelLabel="Keep editing"
              confirmLabel="Discard changes"
              onCancel={() => decide(false)}
              onConfirm={() => decide(true)}
            />
          </div>
        )}
      </div>
    </Navigation.Provider>
  );
}

type HistoryNavigation = EventTarget & {
  currentEntry?: { key: string; index: number };
  traverseTo?: (key: string) => { finished: Promise<unknown> };
};

export function useLeaveGuard(dirty: boolean, busy: boolean) {
  const navigation = useContext(Navigation);
  useLayoutEffect(() => {
    navigation.editor(dirty, busy);
    if (!dirty && !busy) return;
    const url = location.href;

    const state = history.state;
    // A same-document Back/Forward does not fire beforeunload or Link.onNavigate.
    const historyNavigation = (
      window as Window & { navigation?: HistoryNavigation }
    ).navigation;
    const origin = historyNavigation?.currentEntry;
    let approved: string | undefined;
    function traverse(event: Event) {
      const move = event as Event & {
        navigationType: string;
        destination: { sameDocument: boolean; url: string; key: string };
      };
      if (
        move.navigationType !== "traverse" ||
        !move.destination.sameDocument ||
        !event.cancelable ||
        !historyNavigation?.traverseTo ||
        !origin
      )
        return;
      const key = move.destination.key;
      if (!key || key === origin.key || key === approved) return;
      if (
        navigation.guard(() => {
          approved = key;
          historyNavigation.traverseTo!(key).finished.catch(() => {
            approved = undefined;
          });
        })
      )
        event.preventDefault();
    }
    historyNavigation?.addEventListener("navigate", traverse);
    function guard(event: PopStateEvent) {
      const current = historyNavigation?.currentEntry;
      if (approved && current?.key === approved) {
        approved = undefined;
        return;
      }
      if (location.href === url) return;
      // popstate has already changed the history position. Never await a modal here.
      if (
        !navigation.blocked() &&
        window.confirm("Discard your unsaved changes?")
      )
        return;
      event.stopImmediatePropagation();
      if (current && origin && current.index !== origin.index)
        history.go(origin.index - current.index);
      else history.pushState(state, "", url);
    }
    navigation.historyGuard(guard);
    return () => {
      historyNavigation?.removeEventListener("navigate", traverse);
      navigation.editor(false, false);
      navigation.historyGuard(null);
    };
  }, [dirty, busy, navigation]);
  return navigation.saving;
}

export function AdminLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
}) {
  const navigation = useContext(Navigation);
  const router = useRouter();
  function start() {
    const { pathname } = new URL(href, location.href);
    if (pathname !== location.pathname && pathname.startsWith("/admin"))
      navigation.begin(
        pathname.endsWith("/content")
          ? "Opening documentation…"
          : /\/(edit|new)$/.test(pathname)
            ? "Opening editor…"
            : pathname === "/admin"
              ? "Opening dashboard…"
              : "Opening workspace…",
        pathname,
      );
  }
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        if (
          navigation.guard(() => {
            start();
            const options = { scroll: props.scroll };
            if (props.replace) router.replace(href, options);
            else router.push(href, options);
          })
        ) {
          event.preventDefault();
          return;
        }
        start();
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
  const resuming = useRef(false);
  return (
    <form
      action={logout}
      onSubmit={(e) => {
        const form = e.currentTarget;
        if (
          !resuming.current &&
          navigation.guard(() => {
            resuming.current = true;
            try {
              form.requestSubmit();
            } finally {
              resuming.current = false;
            }
          })
        )
          e.preventDefault();
        else navigation.begin("Signing out…", "/admin/login");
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
