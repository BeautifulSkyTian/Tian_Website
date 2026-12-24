"use client";

import Image from "next/image";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { resumeUrl } from "./content";
import face from "./icon.png";

const sections = [
  { id: "intro", label: "Intro" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects" },
  { id: "about", label: "About me" },
];

export function Navigation() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("intro");
  const compact = active !== "intro";
  const toggle = useRef<HTMLButtonElement>(null);
  const meter = useRef<HTMLElement>(null);

  useEffect(() => {
    const bar = meter.current!;
    const targets = sections.map(({ id }) => document.getElementById(id)!);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let previous = window.scrollY;
    let idle: number | undefined;
    let stops: number[] = [];
    let max = 0;

    function rest() {
      window.clearTimeout(idle);
      bar.dataset.pose = "idle";
    }

    function update() {
      const y = Math.max(0, Math.min(window.scrollY, max));
      const atEnd = max > 0 && max - y < 1;
      const progress = atEnd ? 1 : max ? y / max : 0;
      bar.style.setProperty("--progress", progress * 100 + "%");

      let current = 0;
      for (let i = 1; i < stops.length; i++) {
        if (atEnd || (y > 0 && y >= stops[i] - 1)) current = i;
      }
      setActive(sections[current].id);
      if (current !== 0) setOpen(false);

      if (!reduced.matches && y !== previous && current !== 0) {
        bar.dataset.pose = y > previous ? "right" : "left";
        window.clearTimeout(idle);
        idle = window.setTimeout(rest, 170);
      }
      previous = y;
    }

    // Use the browser's anchor offset for both the reading line and the dots.
    function measure() {
      const root = document.documentElement;
      max = Math.max(0, root.scrollHeight - window.innerHeight);
      const offset = parseFloat(getComputedStyle(root).scrollPaddingTop);
      stops = targets.map((element, i) => {
        const top = element.getBoundingClientRect().top + window.scrollY;
        const stop = Math.max(0, Math.min(max, top - offset));
        bar.style.setProperty("--" + sections[i].id, (max ? 100 * stop / max : 0) + "%");
        return stop;
      });
      previous = window.scrollY;
      update();
    }

    const observer = new ResizeObserver(measure);
    targets.forEach(target => observer.observe(target));
    observer.observe(document.body);
    reduced.addEventListener("change", rest);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", update, { passive: true });
    measure();

    return () => {
      rest();
      observer.disconnect();
      reduced.removeEventListener("change", rest);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", update);
    };
  }, []);

  return (
    <>
      <header className={compact ? "compact" : ""} inert={compact}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            setOpen(false);
            toggle.current?.focus();
          }
        }}>
        <div className="wrap nav-inner">
          <a className="brand" href="#top" onClick={() => setOpen(false)}>
            <Image src={face} alt="" width={42} height={42} unoptimized />
            Tianqi Pan
          </a>
          <button type="button" className="menu" ref={toggle}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open} aria-controls="navigation" onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
          <nav id="navigation" className={open ? "open" : ""} aria-label="Main">
            {sections.slice(1).map(({ id, label }) => (
              <a key={id} href={"#" + id} onClick={() => setOpen(false)}>{label}</a>
            ))}
            <a className="resume-link" href={resumeUrl}>Résumé <ArrowUpRight size={17}/></a>
          </nav>
        </div>
      </header>
      <nav className={"meter" + (compact ? " visible" : "")} ref={meter}
        aria-label="Page sections" inert={!compact}>
        <div className="track" aria-hidden="true">
          <div className="marker">
            <Image className="idle" src="/mascot-idle.webp" alt="" width={36} height={45} loading="eager" unoptimized/>
            {["left", "right"].map(side =>
              <Image key={side} className={side} src={`/mascot-push-${side}.webp`} alt=""
                width={54} height={36} loading="eager" unoptimized/>
            )}
          </div>
        </div>
        <div className="stops">
          {sections.map(({ id, label }) =>
            <a key={id} className={"stop-" + id} href={"#" + id}
              aria-current={active === id ? "location" : undefined}>
              <span>{label}</span>
            </a>
          )}
        </div>
      </nav>
    </>
  );
}
