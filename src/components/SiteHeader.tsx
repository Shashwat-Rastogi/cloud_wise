"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ChevronDown,
  ExternalLink,
  RotateCcw,
  Terminal,
  User,
} from "lucide-react";
import { STUDENT_META } from "@/config/cloudwise";
import { CloudWiseMark } from "@/components/CloudWiseMark";

const NAV_LINKS = [
  { href: "/", label: "Advisor" },
  { href: "/compare", label: "Compare Scenarios" },
  { href: "/how-we-decide", label: "How We Decide" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 10);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const handleReplayIntro = () => {
    setMenuOpen(false);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem("cloudwise_intro_dismissed");
      } catch {
        // ignore storage restrictions
      }
      if (pathname === "/") {
        window.dispatchEvent(new CustomEvent("cloudwise:replay-intro"));
      } else {
        router.push("/?intro=1");
      }
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 transition-[background-color,border-color,box-shadow] duration-300 ${
        scrolled
          ? "border-b border-[#E7E4DE] bg-[#F6F3ED]/95 shadow-[0_6px_24px_-18px_rgba(32,35,50,0.22)]"
          : "border-b border-[#E7E4DE]/70 bg-[#F6F3ED]/85"
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6 md:flex-nowrap lg:px-8">
        {/* Brand Identity */}
        <Link
          href="/"
          className="group flex items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
        >
          <CloudWiseMark
            tone="dark"
            className="h-9 w-9 transition-transform duration-300 group-hover:-translate-y-0.5"
          />
          <span className="flex flex-col">
            <span className="font-serif text-[21px] leading-none tracking-tight text-[#202332]">
              {STUDENT_META.appName}
            </span>
            <span className="mt-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#747783]">
              ABES Cloud · Problem 0{STUDENT_META.problem}
            </span>
          </span>
        </Link>

        {/* Primary Navigation */}
        <nav
          aria-label="Primary Navigation"
          className="flex flex-wrap items-center gap-1 sm:gap-2"
        >
          {NAV_LINKS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/" || pathname.startsWith("/scenario")
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                data-active={isActive ? "true" : "false"}
                className={`cw-nav-link whitespace-nowrap rounded-md px-3 py-2 text-[13px] font-semibold tracking-[0.01em] transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8] ${
                  isActive
                    ? "text-[#202332]"
                    : "text-[#747783] hover:text-[#202332]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Refined User Profile & Dropdown */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="group inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-3.5 py-1.5 text-xs font-medium text-[#202332] transition-all duration-200 hover:border-[#A39BC8] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
          >
            <span
              className="h-2 w-2 rounded-full bg-[#91A697] ring-2 ring-[#91A697]/25"
              aria-hidden="true"
            />
            <span className="font-semibold tracking-tight">
              {STUDENT_META.name}
            </span>
            <span className="hidden font-mono text-[11px] text-[#747783] sm:inline tabular-nums">
              {STUDENT_META.rollNo}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 text-[#747783] transition-transform duration-200 ${
                menuOpen ? "rotate-180 text-[#202332]" : ""
              }`}
              aria-hidden="true"
            />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="cw-animate-fade-in absolute right-0 mt-2 w-72 origin-top-right rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] p-3 shadow-[0_18px_40px_-16px_rgba(32,35,50,0.22)]"
            >
              <div className="border-b border-[#E7E4DE] pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#202332] text-[#F6F3ED]">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-[#202332]">
                      {STUDENT_META.name}
                    </p>
                    <p className="font-mono text-[11px] text-[#747783] tabular-nums">
                      Roll No: {STUDENT_META.rollNo}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-2 space-y-1 text-xs">
                <a
                  href={`https://github.com/${STUDENT_META.githubUsername}`}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 font-medium text-[#202332] transition-colors hover:bg-[#EFECE4]"
                >
                  <span className="inline-flex items-center gap-2">
                    <ExternalLink
                      className="h-3.5 w-3.5 text-[#747783]"
                      aria-hidden="true"
                    />
                    GitHub · {STUDENT_META.githubUsername}
                  </span>
                </a>

                <a
                  href="/health"
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 font-medium text-[#202332] transition-colors hover:bg-[#EFECE4]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Activity
                      className="h-3.5 w-3.5 text-[#91A697]"
                      aria-hidden="true"
                    />
                    Health Endpoint
                  </span>
                  <span className="font-mono text-[10px] text-[#747783]">
                    GET /health
                  </span>
                </a>

                <Link
                  href="/how-we-decide"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 font-medium text-[#202332] transition-colors hover:bg-[#EFECE4]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Terminal
                      className="h-3.5 w-3.5 text-[#A39BC8]"
                      aria-hidden="true"
                    />
                    Rate Card &amp; Rulebook
                  </span>
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleReplayIntro}
                  className="flex w-full items-center justify-between rounded-lg border-t border-[#E7E4DE] px-2.5 pb-1.5 pt-2.5 text-left font-medium text-[#B97A58] transition-colors hover:bg-[#EFECE4]"
                >
                  <span className="inline-flex items-center gap-2">
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Replay Welcome Intro
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
