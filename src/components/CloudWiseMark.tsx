import React from "react";

interface CloudWiseMarkProps {
  className?: string;
  tone?: "dark" | "light" | "observatory";
}

export function CloudWiseMark({
  className = "h-8 w-8",
  tone = "dark",
}: CloudWiseMarkProps) {
  const isObs = tone === "observatory";
  const strokeMain = isObs ? "#F4F0E7" : tone === "dark" ? "#202332" : "#F6F3ED";
  const nodeAccent = isObs ? "#D9EF79" : "#B97A58";
  const nodeSecondary = isObs ? "#A99AFF" : "#A39BC8";
  const nodeTertiary = isObs ? "#FF806D" : "#91A697";
  const fillInner = isObs ? "#1B2235" : tone === "dark" ? "#FBF9F5" : "#282C3E";
  const borderStroke = isObs ? "#293148" : strokeMain;

  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="33"
        height="33"
        rx="8"
        fill={fillInner}
        stroke={borderStroke}
        strokeOpacity={isObs ? 1 : tone === "dark" ? 0.16 : 0.22}
        strokeWidth="1.2"
      />
      {/* Interconnected architectural topology */}
      <path
        d="M10.5 22.5H24.5C26.4 22.5 27.8 21.1 27.8 19.3C27.8 17.6 26.6 16.3 25 16.1C24.4 12.9 21.7 10.6 18.4 10.6C14.9 10.6 12.1 13.1 11.7 16.5C9.6 16.8 8.2 18.3 8.2 20.1C8.2 21.5 9.2 22.5 10.5 22.5Z"
        stroke={strokeMain}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13 18.5L18 15L23 18.5"
        stroke={nodeSecondary}
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="15" r="2" fill={nodeAccent} />
      <circle cx="13" cy="18.5" r="1.5" fill={nodeSecondary} />
      <circle cx="23" cy="18.5" r="1.5" fill={nodeTertiary} />
    </svg>
  );
}
