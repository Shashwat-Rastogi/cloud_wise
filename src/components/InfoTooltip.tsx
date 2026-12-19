"use client";

import React, { useId, useState } from "react";
import { Info } from "lucide-react";

interface InfoTooltipProps {
  label: string;
  explanation: string;
  tone?: "light" | "dark";
}

export function InfoTooltip({
  label,
  explanation,
  tone = "light",
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={`Explain ${label}`}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        className={`inline-flex h-4 w-4 items-center justify-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#A39BC8] ${
          tone === "dark"
            ? "border-[#F6F3ED]/25 text-[#A39BC8] hover:border-[#F6F3ED]/60 hover:text-[#F6F3ED]"
            : "border-[#E7E4DE] bg-[#FBF9F5] text-[#747783] hover:border-[#A39BC8] hover:text-[#202332]"
        }`}
      >
        <Info className="h-2.5 w-2.5" aria-hidden="true" />
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 z-40 mb-1.5 w-60 -translate-x-1/2 rounded-xl border border-[#202332]/20 bg-[#202332] px-3 py-2 text-left font-sans text-[11px] font-normal normal-case tracking-normal leading-snug text-[#F6F3ED] shadow-lg"
        >
          {explanation}
        </span>
      )}
    </span>
  );
}
