"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";

export function ReplayIntroButton() {
  const pathname = usePathname();
  const router = useRouter();

  const handleReplay = () => {
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem("cloudwise_intro_dismissed");
      } catch {
      }
      if (pathname === "/") {
        window.dispatchEvent(new CustomEvent("cloudwise:replay-intro"));
        return;
      }
    }
    router.push("/?intro=1");
  };

  return (
    <button
      type="button"
      onClick={handleReplay}
      className="font-mono text-[11px] font-medium text-[#B97A58] underline underline-offset-4 transition-colors hover:text-[#202332] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8]"
    >
      Replay intro
    </button>
  );
}
