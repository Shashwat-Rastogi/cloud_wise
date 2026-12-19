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

interface NavGroup {
  id: "advisor" | "lab" | "intelligence" | "reporting";
  label: string;
  href: string;
  items: Array<{ label: string; href: string; desc: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "advisor",
    label: "Advisor",
    href: "/",
    items: [
      {
        label: "Workload Advisor",
        href: "/",
        desc: "24-hr curve, cost matrix & elasticity",
      },
      {
        label: "Saved Scenarios",
        href: "/compare",
        desc: "Inspect & compare persisted scenarios",
      },
    ],
  },
  {
    id: "lab",
    label: "Engineering Lab",
    href: "/lab?tab=blast",
    items: [
      {
        label: "Blast Lab",
        href: "/lab?tab=blast",
        desc: "Load spikes & 1-hr delay deficits",
      },
      {
        label: "Campus Pulse",
        href: "/lab?tab=pulse",
        desc: "7 synthetic campus traffic profiles",
      },
      {
        label: "What-If Explorer",
        href: "/lab?tab=whatif",
        desc: "Single-variable cost sensitivity",
      },
    ],
  },
  {
    id: "intelligence",
    label: "Intelligence",
    href: "/intelligence?tab=dna",
    items: [
      {
        label: "Decision DNA",
        href: "/intelligence?tab=dna",
        desc: "Rule audit & counterfactual explorer",
      },
      {
        label: "FinOps Intelligence",
        href: "/intelligence?tab=finops",
        desc: "Unit economics & cost attribution",
      },
      {
        label: "Security Sentinel",
        href: "/intelligence?tab=security",
        desc: "10-control architecture assessment",
      },
      {
        label: "Architecture Blueprint",
        href: "/intelligence?tab=blueprint",
        desc: "Dynamic trust-boundary diagram",
      },
    ],
  },
  {
    id: "reporting",
    label: "Reporting",
    href: "/verdict",
    items: [
      {
        label: "Engineering Verdict",
        href: "/verdict",
        desc: "Complete auditable decision report",
      },
      {
        label: "Compare Scenarios",
        href: "/compare",
        desc: "Side-by-side scenario deltas",
      },
      {
        label: "How We Decide",
        href: "/how-we-decide",
        desc: "Transparent rules & rate card",
      },
    ],
  },
];

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [openNavGroup, setOpenNavGroup] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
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
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenNavGroup(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setOpenNavGroup(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const isGroupActive = (id: NavGroup["id"]) => {
    if (id === "advisor") return pathname === "/" || pathname.startsWith("/scenario");
    if (id === "lab") return pathname.startsWith("/lab");
    if (id === "intelligence") return pathname.startsWith("/intelligence");
    return (
      pathname.startsWith("/verdict") ||
      pathname.startsWith("/compare") ||
      pathname.startsWith("/how-we-decide")
    );
  };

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
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-2 sm:px-6 sm:py-3 lg:flex-nowrap lg:px-8">
        {/* Brand Identity */}
        <Link
          href="/"
          className="order-1 group flex shrink-0 items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8] sm:gap-3"
        >
          <CloudWiseMark
            tone="dark"
            className="h-8 w-8 shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5 sm:h-9 sm:w-9"
          />
          <span className="flex flex-col whitespace-nowrap">
            <span className="font-serif text-[19px] leading-none tracking-tight text-[#202332] sm:text-[21px]">
              {STUDENT_META.appName}
            </span>
            <span className="mt-1 hidden font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#747783] sm:block">
              ABES Cloud · Intelligence
            </span>
          </span>
        </Link>

        {/* Four-Pillar Navigation */}
        <nav
          ref={navRef}
          aria-label="Primary Navigation"
          className="order-3 flex w-full flex-wrap items-center gap-x-1 gap-y-0.5 border-t border-[#E7E4DE]/60 pt-1.5 lg:order-2 lg:w-auto lg:border-t-0 lg:pt-0 sm:gap-1"
        >
          {NAV_GROUPS.map((group) => {
            const active = isGroupActive(group.id);
            const open = openNavGroup === group.id;
            return (
              <div key={group.id} className="relative">
                <div className="flex items-center">
                  <Link
                    href={group.href}
                    data-active={active ? "true" : "false"}
                    onClick={() => setOpenNavGroup(null)}
                    className={`cw-nav-link whitespace-nowrap rounded-md px-1.5 py-1 text-[12px] font-semibold tracking-[0.01em] transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8] sm:px-2.5 sm:py-2 sm:text-[13px] ${
                      active
                        ? "text-[#202332]"
                        : "text-[#747783] hover:text-[#202332]"
                    }`}
                  >
                    {group.label}
                  </Link>
                  <button
                    type="button"
                    aria-label={`Toggle ${group.label} menu`}
                    aria-expanded={open}
                    onClick={() =>
                      setOpenNavGroup((cur) =>
                        cur === group.id ? null : group.id
                      )
                    }
                    className="-ml-1 rounded p-1 text-[#747783] transition-colors hover:text-[#202332] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-200 ${
                        open ? "rotate-180 text-[#202332]" : ""
                      }`}
                    />
                  </button>
                </div>

                {open && (
                  <div className="cw-animate-fade-in absolute left-0 mt-1.5 w-64 rounded-xl border border-[#E7E4DE] bg-[#FBF9F5] p-2 shadow-[0_18px_38px_-16px_rgba(32,35,50,0.22)]">
                    <p className="px-2.5 pb-1.5 pt-1 font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#747783]">
                      {group.label}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <Link
                          key={item.label}
                          href={item.href}
                          onClick={() => setOpenNavGroup(null)}
                          className="block rounded-lg px-2.5 py-2 transition-colors hover:bg-[#EFECE4]"
                        >
                          <span className="block text-xs font-semibold text-[#202332]">
                            {item.label}
                          </span>
                          <span className="block text-[10.5px] text-[#747783]">
                            {item.desc}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Refined User Profile & Dropdown */}
        <div ref={menuRef} className="order-2 relative lg:order-3">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#E7E4DE] bg-[#FBF9F5] px-2.5 py-1 text-[11.5px] font-medium text-[#202332] transition-all duration-200 hover:border-[#A39BC8] hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8] sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-xs"
          >
            <span
              className="h-2 w-2 rounded-full bg-[#91A697] ring-2 ring-[#91A697]/25"
              aria-hidden="true"
            />
            <span className="font-semibold tracking-tight">
              {STUDENT_META.name}
            </span>
            <span className="hidden font-mono text-[11px] text-[#747783] 2xl:inline tabular-nums">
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
                <Link
                  href="/verdict"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 font-medium text-[#202332] transition-colors hover:bg-[#EFECE4]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Terminal
                      className="h-3.5 w-3.5 text-[#B97A58]"
                      aria-hidden="true"
                    />
                    Engineering Verdict Report
                  </span>
                </Link>

                <a
                  href={`https://github.com/${STUDENT_META.githubUsername}/cloud_wise`}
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
                    GitHub · {STUDENT_META.githubUsername}/cloud_wise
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
