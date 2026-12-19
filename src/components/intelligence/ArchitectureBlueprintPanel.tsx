"use client";

import React, { useMemo, useRef, useState } from "react";
import { Download, FileCode2, FileImage, Network } from "lucide-react";
import { generateArchitectureBlueprint } from "@/lib/architecture-blueprint";
import { runEstimate } from "@/lib/cloudwise-engine";
import { buildEngineeringVerdict } from "@/lib/engineering-verdict";
import { exportEngineeringVerdictPdf } from "@/lib/pdf-export";
import type { SecurityEvidenceInput } from "@/lib/intelligence-types";
import type { WorkloadInput } from "@/lib/types";

interface ArchitectureBlueprintPanelProps {
  baseWorkload: Required<WorkloadInput>;
  securityEvidence?: Partial<SecurityEvidenceInput>;
}

export function ArchitectureBlueprintPanel({
  baseWorkload,
  securityEvidence,
}: ArchitectureBlueprintPanelProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>("api");

  const estimate = useMemo(() => runEstimate(baseWorkload), [baseWorkload]);
  const blueprint = useMemo(
    () => generateArchitectureBlueprint(estimate),
    [estimate]
  );

  const selectedNode =
    blueprint.nodes.find((n) => n.id === selectedNodeId) ?? blueprint.nodes[0];

  const handleDownloadSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([serialized], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cloudwise-blueprint-${blueprint.deploymentModel.toLowerCase()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const svgBlob = new Blob([serialized], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 680;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#F6F3ED";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) {
            const pngUrl = URL.createObjectURL(pngBlob);
            const a = document.createElement("a");
            a.href = pngUrl;
            a.download = `cloudwise-blueprint-${blueprint.deploymentModel.toLowerCase()}.png`;
            a.click();
            URL.revokeObjectURL(pngUrl);
          }
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleDownloadPdf = () => {
    const verdict = buildEngineeringVerdict(baseWorkload, {
      estimate,
      securityEvidence,
    });
    exportEngineeringVerdictPdf(verdict);
  };

  const w = 820;
  const h = 340;
  const isHybrid = blueprint.deploymentModel === "Hybrid";

  const nodeCoords: Record<string, { x: number; y: number }> = useMemo(() => {
    const coords: Record<string, { x: number; y: number }> = {};
    if (isHybrid) {
      coords["users"] = { x: 85, y: 170 };
      coords["frontend"] = { x: 300, y: 95 };
      coords["compute"] = { x: 525, y: 95 };
      coords["api"] = { x: 400, y: 245 };
      coords["database"] = { x: 645, y: 245 };
    } else {
      const total = blueprint.nodes.length;
      blueprint.nodes.forEach((n, idx) => {
        coords[n.id] = {
          x: 90 + (idx * 640) / Math.max(1, total - 1),
          y: 170,
        };
      });
    }
    return coords;
  }, [blueprint.nodes, isHybrid]);

  return (
    <div className="space-y-6">
      <div className="cw-card rounded-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E4DE] pb-4">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#B97A58]">
              MODULE 06 / ARCHITECTURE BLUEPRINT GENERATOR
            </span>
            <h2 className="mt-1 flex items-center gap-2 font-serif text-3xl tracking-tight text-[#202332]">
              <Network className="h-5 w-5 text-[#A39BC8]" />
              {blueprint.title}
            </h2>
            <p className="mt-1 text-xs text-[#747783]">
              Diagram topology, trust boundaries, and component placement react
              automatically to the current recommendation engine output.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#202332] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#F6F3ED] hover:bg-[#2d3247]"
            >
              <FileImage className="h-3.5 w-3.5" /> Export PNG
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E4DE] bg-[#F6F3ED] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#202332] hover:border-[#202332]"
            >
              <FileCode2 className="h-3.5 w-3.5" /> Export SVG
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#B97A58] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#FBF9F5] hover:bg-[#a66b4b]"
            >
              <Download className="h-3.5 w-3.5" /> Export Verdict PDF
            </button>
          </div>
        </div>

        {/* Dynamic SVG Diagram */}
        <div className="mt-5 overflow-x-auto rounded-2xl border border-[#E7E4DE] bg-[#F6F3ED] p-4">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${w} ${h}`}
            className="h-auto w-full min-w-[640px]"
            role="img"
            aria-label={blueprint.title}
          >
            <defs>
              <marker
                id="cw-arrow"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#747783" />
              </marker>
            </defs>

            {/* Trust Boundaries */}
            {isHybrid ? (
              <>
                <rect
                  x="20"
                  y="35"
                  width="135"
                  height="270"
                  rx="12"
                  fill="#FBF9F5"
                  stroke="#E7E4DE"
                  strokeDasharray="4 4"
                />
                <text
                  x="32"
                  y="54"
                  fontSize="9.5"
                  fontFamily="monospace"
                  fill="#747783"
                >
                  EXTERNAL CLIENTS
                </text>

                <rect
                  x="175"
                  y="25"
                  width="620"
                  height="140"
                  rx="12"
                  fill="#A39BC8"
                  fillOpacity="0.1"
                  stroke="#A39BC8"
                  strokeDasharray="5 4"
                />
                <text
                  x="190"
                  y="45"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#5F578A"
                >
                  PUBLIC CLOUD BURST BOUNDARY (STATELESS COMPUTE)
                </text>

                <rect
                  x="175"
                  y="180"
                  width="620"
                  height="140"
                  rx="12"
                  fill="#202332"
                  fillOpacity="0.06"
                  stroke="#B97A58"
                  strokeWidth="1.5"
                />
                <text
                  x="190"
                  y="200"
                  fontSize="10"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#B97A58"
                >
                  ABES PRIVATE CAMPUS BOUNDARY (RESIDENCY LOCKED)
                </text>
              </>
            ) : (
              <>
                <rect
                  x="20"
                  y="35"
                  width="145"
                  height="270"
                  rx="12"
                  fill="#FBF9F5"
                  stroke="#E7E4DE"
                  strokeDasharray="4 4"
                />
                <text
                  x="32"
                  y="54"
                  fontSize="9.5"
                  fontFamily="monospace"
                  fill="#747783"
                >
                  EXTERNAL CLIENTS
                </text>

                <rect
                  x="180"
                  y="35"
                  width="620"
                  height="270"
                  rx="12"
                  fill={
                    blueprint.deploymentModel === "Private"
                      ? "#B97A58"
                      : "#A39BC8"
                  }
                  fillOpacity="0.08"
                  stroke={
                    blueprint.deploymentModel === "Private"
                      ? "#B97A58"
                      : "#5F578A"
                  }
                  strokeDasharray="5 4"
                />
                <text
                  x="196"
                  y="55"
                  fontSize="10.5"
                  fontWeight="700"
                  fontFamily="monospace"
                  fill="#202332"
                >
                  {blueprint.boundaries[1]?.label ??
                    `${blueprint.deploymentModel.toUpperCase()} CLOUD BOUNDARY`}
                </text>
              </>
            )}

            {/* Edges */}
            {blueprint.edges.map((edge, idx) => {
              const p1 = nodeCoords[edge.from];
              const p2 = nodeCoords[edge.to];
              if (!p1 || !p2) return null;
              const mx = (p1.x + p2.x) / 2;
              const my = (p1.y + p2.y) / 2;
              return (
                <g key={idx}>
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="#747783"
                    strokeWidth="1.5"
                    markerEnd="url(#cw-arrow)"
                  />
                  <rect
                    x={mx - 44}
                    y={my - 11}
                    width="88"
                    height="16"
                    rx="4"
                    fill="#FBF9F5"
                    stroke="#E7E4DE"
                  />
                  <text
                    x={mx}
                    y={my}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontFamily="monospace"
                    fill="#202332"
                  >
                    {edge.label}
                  </text>
                </g>
              );
            })}

            {/* Component Nodes */}
            {blueprint.nodes.map((node) => {
              const pos = nodeCoords[node.id];
              if (!pos) return null;
              const isSelected = node.id === selectedNode.id;
              const isCampus = node.zone === "campus";
              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className="cursor-pointer"
                  onClick={() => setSelectedNodeId(node.id)}
                >
                  <rect
                    x="-62"
                    y="-34"
                    width="124"
                    height="68"
                    rx="10"
                    fill={isCampus ? "#202332" : "#FBF9F5"}
                    stroke={
                      isSelected
                        ? "#B97A58"
                        : isCampus
                          ? "#B97A58"
                          : "#202332"
                    }
                    strokeWidth={isSelected ? 2.4 : 1.3}
                  />
                  <text
                    y="-12"
                    textAnchor="middle"
                    fontSize="8.5"
                    fontFamily="monospace"
                    fontWeight="700"
                    fill={isCampus ? "#A39BC8" : "#B97A58"}
                  >
                    {node.serviceModel.toUpperCase()}
                  </text>
                  <text
                    y="4"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill={isCampus ? "#F6F3ED" : "#202332"}
                  >
                    {node.label.slice(0, 20)}
                  </text>
                  <text
                    y="20"
                    textAnchor="middle"
                    fontSize="8"
                    fontFamily="monospace"
                    fill={isCampus ? "#E7E4DE" : "#747783"}
                  >
                    {node.sublabel.slice(0, 24)}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Interactive Component Inspector */}
        <div className="mt-4 rounded-xl border border-[#202332] bg-[#202332] p-4 text-xs text-[#F6F3ED]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#A39BC8]">
              COMPONENT INSPECTOR · CLICK ANY NODE ABOVE
            </span>
            <span className="font-mono text-[10px] text-[#91A697]">
              ZONE: {selectedNode.zone.toUpperCase()}
            </span>
          </div>
          <p className="mt-1.5 font-serif text-xl">{selectedNode.label}</p>
          <p className="mt-1 text-[#F6F3ED]/80">{selectedNode.explanation}</p>
        </div>
      </div>
    </div>
  );
}
