import { jsPDF } from "jspdf";
import { STUDENT_META } from "@/config/cloudwise";
import { getAnalysingOptionSpec } from "@/lib/cloudwise-engine";
import { SLA_BREACH_DISCLAIMER } from "@/lib/feasibility";
import type { EngineeringVerdictReport } from "@/lib/intelligence-types";
import type { EstimateResponse } from "@/lib/types";

/**
 * Sanitizes text for jsPDF's built-in Helvetica (WinAnsi / Latin-1) encoding
 * so Unicode symbols produced by the engine never render as garbled glyphs.
 */
export function sanitizePdfText(text: string): string {
  return text
    .replace(/₹/g, "INR ")
    .replace(/→/g, "->")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/[–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/÷/g, "/")
    .replace(/[^\x20-\xFF]/g, "?");
}

function formatInr(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-INR ${formatted}` : `INR ${formatted}`;
}

function slugifyName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "scenario";
}

export function exportScenarioPdf(
  estimate: EstimateResponse,
  scenarioId?: string
): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const pdfText = (
    str: string,
    x: number,
    yPos: number,
    options?: Parameters<jsPDF["text"]>[3]
  ) => {
    doc.text(sanitizePdfText(str), x, yPos, options);
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 14) {
      doc.addPage();
      y = 16;
    }
  };

  const drawSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59); // slate-800
    pdfText(title, margin, y);
    y += 2;
    doc.setDrawColor(203, 213, 225); // slate-300
    doc.setLineWidth(0.3);
    doc.line(margin, y, margin + contentWidth, y);
    y += 5;
  };

  // 1. Header Banner
  doc.setFillColor(30, 41, 59);
  doc.rect(margin, y - 4, contentWidth, 26, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  pdfText("CloudWise - ABES Cloud Scenario Report", margin + 4, y + 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  pdfText(
    `Candidate: ${STUDENT_META.name} (${STUDENT_META.rollNo}) | GitHub: ${STUDENT_META.githubUsername}`,
    margin + 4,
    y + 9
  );
  pdfText(
    `Scenario: ${estimate.workload.name}${scenarioId ? ` | Shareable URL: /scenario/${scenarioId}` : ""}`,
    margin + 4,
    y + 14.5
  );
  pdfText(
    `Generated: ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC`,
    margin + 4,
    y + 19.5
  );

  y += 30;

  // 2. Recommendation & Reasoning
  drawSectionTitle("1. Cloud Architecture Recommendation");

  const cheapest =
    estimate.costs.find((c) => c.id === estimate.cheapestOptionId) ??
    estimate.costs[0];

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(79, 70, 229); // indigo-600
  pdfText(
    `Recommended Stack: ${estimate.recommendation.serviceModel} + ${estimate.recommendation.deploymentModel} Cloud`,
    margin,
    y
  );
  y += 5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  pdfText(
    `Lowest 30-Day Monthly Option: ${cheapest.label} (${formatInr(cheapest.totalMonthlyCost)}/mo)`,
    margin,
    y
  );
  y += 5.5;

  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  for (const reason of estimate.recommendation.reasons) {
    const lines = doc.splitTextToSize(
      sanitizePdfText(`- ${reason}`),
      contentWidth - 4
    ) as string[];
    ensureSpace(lines.length * 4.5 + 2);
    doc.text(lines, margin + 2, y);
    y += lines.length * 4.5 + 1;
  }
  y += 3;

  // 3. Workload Summary
  drawSectionTitle("2. Workload Parameters Summary");
  const peakRps = Math.max(...estimate.workload.hourlyRps, 0);
  const avgRps = Math.round(
    estimate.workload.hourlyRps.reduce((s, v) => s + v, 0) / 24
  );

  const summaryRows: [string, string][] = [
    ["Concurrent / Total Users", `${estimate.workload.users.toLocaleString("en-IN")}`],
    ["Peak / Avg Traffic (RPS)", `${peakRps} req/s peak / ${avgRps} req/s avg`],
    ["Storage Allocation", `${estimate.workload.storageGb} GB`],
    ["Monthly Data-Out (Egress)", `${estimate.workload.dataOutGb} GB`],
    ["OS-Level Control Needed", estimate.workload.needsOsControl ? "Yes" : "No"],
    [
      "Data Must Stay On-Campus",
      estimate.workload.dataMustStayOnCampus ? "Yes" : "No",
    ],
    ["Selected IaaS VM Size", estimate.workload.iaasSize.toUpperCase()],
    [
      "Analysing Option",
      estimate.analysingOption
        ? getAnalysingOptionSpec(estimate.analysingOption).label
        : `IaaS VM ${estimate.workload.iaasSize.toUpperCase()}`,
    ],
    [
      "Proactive +1 Standby Buffer",
      estimate.workload.proactiveBuffer ? "Enabled" : "Disabled",
    ],
  ];

  doc.setFontSize(9);
  for (let i = 0; i < summaryRows.length; i += 2) {
    ensureSpace(6);
    const [k1, v1] = summaryRows[i];
    const pair2 = summaryRows[i + 1];

    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    pdfText(`${k1}:`, margin, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    pdfText(v1, margin + 45, y);

    if (pair2) {
      const [k2, v2] = pair2;
      doc.setFont("helvetica", "bold");
      doc.setTextColor(71, 85, 105);
      pdfText(`${k2}:`, margin + 94, y);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(15, 23, 42);
      pdfText(v2, margin + 142, y);
    }
    y += 5.2;
  }
  y += 3;

  // 4. 30-Day Monthly Cost Comparison Table
  drawSectionTitle("3. 30-Day Monthly Cost Comparison (INR)");

  const colX = {
    option: margin,
    compute: margin + 74,
    storage: margin + 104,
    transfer: margin + 132,
    total: margin + 160,
  };

  ensureSpace(10);
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 3.5, contentWidth, 6, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  pdfText("Hosting Option", colX.option + 1, y);
  pdfText("Compute", colX.compute, y);
  pdfText("Storage", colX.storage, y);
  pdfText("Transfer", colX.transfer, y);
  pdfText("Total / Mo", colX.total, y);
  y += 5.5;

  for (const row of estimate.costs) {
    ensureSpace(7);
    const isCheapest = row.id === estimate.cheapestOptionId;
    if (isCheapest) {
      doc.setFillColor(236, 253, 245); // emerald-50
      doc.rect(margin, y - 3.5, contentWidth, 5.8, "F");
    }

    doc.setFont("helvetica", isCheapest ? "bold" : "normal");
    doc.setFontSize(8.3);
    doc.setTextColor(isCheapest ? 6 : 15, isCheapest ? 95 : 23, isCheapest ? 70 : 42);

    const labelStr = isCheapest ? `${row.label} [Best]` : row.label;
    pdfText(labelStr.slice(0, 40), colX.option + 1, y);
    pdfText(formatInr(row.computeCost), colX.compute, y);
    pdfText(formatInr(row.storageCost), colX.storage, y);
    pdfText(formatInr(row.transferCost), colX.transfer, y);
    pdfText(formatInr(row.totalMonthlyCost), colX.total, y);
    y += 5.5;
  }
  y += 3;

  // 5. Elasticity Summary
  drawSectionTitle("4. 24-Hour Elasticity & Simulated Capacity-Related SLA Analysis");
  const { elasticity } = estimate;
  const savingsLine =
    elasticity.moneySavedPerMonth >= 0
      ? `Monthly Savings vs Fixed Peak: ${formatInr(elasticity.moneySavedPerMonth)}/mo`
      : `Net Standby Cost vs Fixed Peak: ${formatInr(Math.abs(elasticity.moneySavedPerMonth))}/mo`;

  const breachStr =
    elasticity.slaBreachHours.length === 0
      ? "None (0 simulated capacity-related SLA breach hours)"
      : elasticity.slaBreachHours
          .map((h) => `${String(h).padStart(2, "0")}:00`)
          .join(", ");

  const peakDeficitRow = elasticity.hourly.reduce(
    (worst, r) => (r.unservedRps > worst.unservedRps ? r : worst),
    elasticity.hourly[0]
  );
  const peakDeficitPct =
    peakDeficitRow && peakDeficitRow.rps > 0
      ? Math.round((peakDeficitRow.unservedRps / peakDeficitRow.rps) * 100)
      : 0;
  const peakEffCap = Math.round(
    (peakDeficitRow?.activeInstances ?? 0) * elasticity.effectiveCapacityPerInstance
  );

  const elasticityLines = [
    `VM Tier Simulated: ${elasticity.instanceLabel} (Effective 70% target cap: ${elasticity.effectiveCapacityPerInstance} req/s per instance)`,
    `Daily Instance-Hours: ${elasticity.totalDynamicInstanceHours} dynamic vs ${elasticity.totalFixedInstanceHours} fixed-peak (${elasticity.fixedPeakInstances} peak instances)`,
    `Over-Provisioning Waste Avoided: ${elasticity.overProvisioningWastePercent}% | ${savingsLine}`,
    `Simulated Capacity-Related SLA Breach Hours (1-hr scale-up delay): ${breachStr}`,
    `Worst Hour Detail: Req ${peakDeficitRow?.neededInstances ?? 0}, Active ${peakDeficitRow?.activeInstances ?? 0}, Pending ${Math.max(0, (peakDeficitRow?.neededInstances ?? 0) - (peakDeficitRow?.activeInstances ?? 0))}, Eff Cap ${peakEffCap} req/s vs Req ${peakDeficitRow?.rps ?? 0} req/s (Deficit ${peakDeficitRow?.unservedRps ?? 0} req/s / ${peakDeficitPct}%)`,
    `Note (SIMULATED CAPACITY-RELATED SLA BREACH): ${SLA_BREACH_DISCLAIMER}`,
  ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  for (const line of elasticityLines) {
    const wrapped = doc.splitTextToSize(sanitizePdfText(line), contentWidth) as string[];
    ensureSpace(wrapped.length * 4.5 + 1.5);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.5 + 1;
  }
  y += 3;

  // 6. Mixed Plan Optimizer & 48-Month Break-Even
  drawSectionTitle("5. Mixed Plan Optimizer & 48-Month Break-Even");
  const { mixedPlan, breakEven } = estimate;
  const lastPoint = breakEven.series[breakEven.series.length - 1];

  const breakEvenText =
    breakEven.breakEvenMonth !== null
      ? `On-Premise breaks even with ${breakEven.cloudOptionLabel} at Month ${breakEven.breakEvenMonth}.`
      : `Cloud (${breakEven.cloudOptionLabel}) stays cheaper than On-Premise for all ${breakEven.horizonMonths} months.`;

  const closingLines = [
    mixedPlan.available === false
      ? `Mixed Plan (${estimate.analysingOption ? getAnalysingOptionSpec(estimate.analysingOption).label : "PaaS"}): ${mixedPlan.unavailableReason ?? "Reserved pricing not available for PaaS"}`
      : `Optimal Mixed Plan (${mixedPlan.iaasSize.toUpperCase()}): ${mixedPlan.reservedBaseCount} Reserved base instance(s) + On-Demand burst`,
    mixedPlan.available === false
      ? `On-Demand Compute + Storage + Transfer: ${formatInr(mixedPlan.onDemandBurstMonthlyCost)} + ${formatInr(mixedPlan.storageCost)} + ${formatInr(mixedPlan.transferCost)} = ${formatInr(mixedPlan.totalMonthlyCost)}/mo`
      : `Mixed Breakdown: Reserved ${formatInr(mixedPlan.reservedMonthlyCost)} + Burst ${formatInr(mixedPlan.onDemandBurstMonthlyCost)} + Storage ${formatInr(mixedPlan.storageCost)} + Transfer ${formatInr(mixedPlan.transferCost)} = ${formatInr(mixedPlan.totalMonthlyCost)}/mo`,
    ...(mixedPlan.available === false
      ? []
      : [
          `Mixed Plan Savings: ${formatInr(mixedPlan.savingsVsPureOnDemand)} vs Pure On-Demand | ${formatInr(mixedPlan.savingsVsPureReserved)} vs Pure Reserved`,
        ]),
    ...(breakEven.sizingAssumptionText
      ? [`On-Premise Sizing: ${breakEven.sizingAssumptionText}`]
      : []),
    `Break-Even Analysis (${breakEven.horizonMonths}-Month Horizon): ${breakEvenText}`,
    lastPoint
      ? `48-Month Cumulative TCO: Cloud ${formatInr(lastPoint.cloudCumulative)} vs On-Premise ${formatInr(lastPoint.onPremiseCumulative)}`
      : "",
  ].filter(Boolean);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  for (const line of closingLines) {
    const wrapped = doc.splitTextToSize(sanitizePdfText(line), contentWidth) as string[];
    ensureSpace(wrapped.length * 4.5 + 1.5);
    doc.text(wrapped, margin, y);
    y += wrapped.length * 4.5 + 1;
  }

  // Footer note
  ensureSpace(10);
  y += 4;
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  pdfText(
    "CloudWise - Simulated ABES Cloud rate card (zero real cloud spend). Generated client-side via jsPDF.",
    margin,
    y
  );

  const slug = slugifyName(estimate.workload.name);
  doc.save(`cloudwise-${slug}.pdf`);
}

/**
 * Generates a polished multi-page A4 Engineering Verdict PDF grounded
 * entirely in the computed CloudWise 2.0 scenario report.
 */
export function exportEngineeringVerdictPdf(
  verdict: EngineeringVerdictReport
): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const pdfText = (
    str: string,
    x: number,
    yPos: number,
    options?: Parameters<jsPDF["text"]>[3]
  ) => {
    doc.text(sanitizePdfText(str), x, yPos, options);
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const drawHeading = (num: string, title: string) => {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(32, 35, 50); // Midnight Ink
    pdfText(`${num}. ${title}`, margin, y);
    y += 2;
    doc.setDrawColor(185, 122, 88); // Antique Copper rule
    doc.setLineWidth(0.35);
    doc.line(margin, y, margin + contentWidth, y);
    y += 5;
  };

  const writeWrappedBullets = (items: string[], indent = 2) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(45, 50, 68);
    for (const item of items) {
      const lines = doc.splitTextToSize(
        sanitizePdfText(`- ${item}`),
        contentWidth - indent - 1
      ) as string[];
      ensureSpace(lines.length * 4.2 + 1.5);
      doc.text(lines, margin + indent, y);
      y += lines.length * 4.2 + 1;
    }
    y += 2;
  };

  // Cover Header Banner
  doc.setFillColor(32, 35, 50); // Midnight Ink #202332
  doc.rect(margin, y - 4, contentWidth, 30, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(246, 243, 237);
  pdfText("CloudWise 2.0 - Engineering Verdict Report", margin + 4, y + 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.6);
  doc.setTextColor(163, 155, 200);
  pdfText(
    `Author: ${STUDENT_META.name} (${STUDENT_META.rollNo}) | Config: ${verdict.configVersion} | Engine: ${verdict.engineVersion}`,
    margin + 4,
    y + 9
  );
  doc.setTextColor(231, 228, 222);
  pdfText(
    `Workload: ${verdict.executiveSummary.workloadName}${verdict.scenarioId ? ` | Scenario ID: ${verdict.scenarioId}` : ""} | Fingerprint: ${verdict.workloadFingerprint}`,
    margin + 4,
    y + 14.5
  );
  pdfText(
    `Verdict ID: ${verdict.verdictId} | Generated: ${verdict.generatedAt.replace("T", " ").slice(0, 19)} UTC`,
    margin + 4,
    y + 20
  );

  y += 33;

  // 1. Executive Summary
  drawHeading("1", "Executive Summary");
  const { executiveSummary } = verdict;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.8);
  doc.setTextColor(185, 122, 88);
  pdfText(
    `Recommended Architecture: ${executiveSummary.recommendedServiceModel} on ${executiveSummary.recommendedDeploymentModel} Cloud | Est. ${formatInr(executiveSummary.estimatedMonthlyCostInr)}/mo`,
    margin,
    y
  );
  y += 5;
  writeWrappedBullets([
    `Compute Strategy: ${executiveSummary.recommendedComputeStrategy}`,
    `Primary Engineering Risk: ${executiveSummary.primaryEngineeringRisk}`,
    ...executiveSummary.keyFindings,
  ]);

  // 2. Architecture Explanation
  drawHeading("2", "Architecture Verdict & Decision DNA");
  const { architectureVerdict } = verdict;
  writeWrappedBullets([
    `Triggered Rules: ${architectureVerdict.triggeredRuleIds.join(", ")}`,
    ...architectureVerdict.whyRecommended,
    ...architectureVerdict.influencingConstraints.slice(0, 4),
    ...architectureVerdict.rejectedAlternatives
      .slice(0, 4)
      .map((a) => `Alternative Rejected (${a.option}): ${a.reason}`),
  ]);

  // 3. Capacity Analysis
  drawHeading("3", "Capacity & Elasticity Analysis (Blast Lab)");
  const { capacityVerdict } = verdict;
  const worstHour =
    capacityVerdict.mostProblematicHour !== null
      ? verdict.blastLab.hourly[capacityVerdict.mostProblematicHour]
      : verdict.blastLab.hourly.reduce(
          (w, r) => (r.offeredRps > w.offeredRps ? r : w),
          verdict.blastLab.hourly[0]
        );
  writeWrappedBullets([
    `Peak Required Instances: ${capacityVerdict.peakRequiredInstances} | Effective 70% Unit Capacity: ${capacityVerdict.effectiveCapacityPerInstanceRps} req/s (Total Peak Capacity: ${capacityVerdict.totalPeakCapacityRps} req/s)`,
    `Worst Hour (${String(worstHour?.hour ?? 0).padStart(2, "0")}:00): Req ${worstHour?.requiredInstances ?? 0}, Active ${worstHour?.activeInstances ?? 0}, Pending ${worstHour?.pendingInstances ?? 0}, Eff Cap ${worstHour?.availableCapacityRps ?? 0} req/s, Req RPS ${worstHour?.offeredRps ?? 0} req/s, Deficit ${worstHour?.capacityDeficitRps ?? 0} req/s (${worstHour?.capacityDeficitPercent ?? 0}%)`,
    `Simulated Capacity-Related SLA Breach Hours: ${capacityVerdict.slaBreachHours.length === 0 ? "0 hrs" : capacityVerdict.slaBreachHours.map((h) => `${String(h).padStart(2, "0")}:00`).join(", ")}`,
    `Most Problematic Hour: ${capacityVerdict.mostProblematicHourExplanation}`,
    `Pending Activation Rule: ${capacityVerdict.pendingActivationNote}`,
    `Fixed-Peak Waste Avoided: ${capacityVerdict.overProvisioningWastePercent}% | ${capacityVerdict.bufferEffectivenessNote}`,
    `Note (SIMULATED CAPACITY-RELATED SLA BREACH): ${SLA_BREACH_DISCLAIMER}`,
  ]);

  // 4. Cost Analysis
  drawHeading("4", "FinOps Cost & Break-Even Analysis");
  const { financialVerdict } = verdict;
  writeWrappedBullets([
    `Lowest-Cost Feasible Plan: ${financialVerdict.cheapestFeasiblePlan} = ${formatInr(financialVerdict.monthlyTotalCostInr)}/mo (Compute ${formatInr(financialVerdict.cheapestOption.computeCost)}, Storage ${formatInr(financialVerdict.cheapestOption.storageCost)}, Transfer ${formatInr(financialVerdict.cheapestOption.transferCost)})`,
    `Unit Cost: ${formatInr(financialVerdict.costPer1000RequestsInr)} per 1,000 requests`,
    `Elasticity Savings vs Fixed Peak: ${formatInr(financialVerdict.savingsVsFixedPeakInr)}/mo`,
    `Mixed Plan: ${financialVerdict.mixedPlanSummary}`,
    `Largest Cost Driver: ${financialVerdict.largestCostDriver}`,
    `Break-Even Finding: ${financialVerdict.breakEvenSummary}`,
    financialVerdict.estimateDisclaimer,
  ]);

  // 5. Security Assessment
  drawHeading("5", "Security Sentinel Architectural Assessment");
  const { securityVerdict, security } = verdict;
  writeWrappedBullets([
    `Status Counts: ${securityVerdict.passCount} PASS | ${securityVerdict.needsAttentionCount} NEEDS ATTENTION | ${securityVerdict.unknownCount} UNKNOWN (missing evidence never defaults to PASS)`,
    ...security.findings.map(
      (f) => `[${f.status}] ${f.control}: ${f.reason} Mitigation: ${f.recommendedMitigation}`
    ),
  ]);

  // 6. Architecture Diagram (Vector Topology Schematic)
  drawHeading("6", `Architecture Blueprint (${verdict.blueprint.title})`);
  ensureSpace(58);
  const diagramY = y;
  doc.setFillColor(246, 243, 237);
  doc.setDrawColor(231, 228, 222);
  doc.rect(margin, diagramY, contentWidth, 50, "FD");

  const nodes = verdict.blueprint.nodes.slice(0, 5);
  const boxW = Math.min(32, (contentWidth - 16) / Math.max(1, nodes.length) - 4);
  const spacing = (contentWidth - 12 - boxW * nodes.length) / Math.max(1, nodes.length - 1);

  nodes.forEach((node, idx) => {
    const bx = margin + 6 + idx * (boxW + spacing);
    const by = diagramY + 12;
    const isCampus = node.zone === "campus";
    doc.setFillColor(isCampus ? 32 : 251, isCampus ? 35 : 249, isCampus ? 50 : 245);
    doc.setDrawColor(isCampus ? 185 : 163, isCampus ? 122 : 155, isCampus ? 88 : 200);
    doc.rect(bx, by, boxW, 24, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(isCampus ? 246 : 32, isCampus ? 243 : 35, isCampus ? 237 : 50);
    const titleLines = doc.splitTextToSize(sanitizePdfText(node.label), boxW - 3) as string[];
    doc.text(titleLines.slice(0, 2), bx + 1.5, by + 6);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(isCampus ? 163 : 116, isCampus ? 155 : 119, isCampus ? 200 : 131);
    const subLines = doc.splitTextToSize(sanitizePdfText(`${node.serviceModel} | ${node.zone}`), boxW - 3) as string[];
    doc.text(subLines.slice(0, 2), bx + 1.5, by + 16);

    if (idx < nodes.length - 1) {
      doc.setDrawColor(116, 119, 131);
      doc.line(bx + boxW, by + 12, bx + boxW + spacing, by + 12);
    }
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(116, 119, 131);
  pdfText(
    `Boundaries: ${verdict.blueprint.boundaries.map((b) => b.label).join(" | ")}`,
    margin + 4,
    diagramY + 45
  );
  y = diagramY + 55;

  // 7. Engineering Trade-offs
  drawHeading("7", "Engineering Trade-Offs");
  writeWrappedBullets(
    verdict.engineeringTradeOffs.map((t) => `${t.dimension}: ${t.tradeOff}`)
  );

  // 8. Final Recommendation
  drawHeading("8", "Final Engineering Recommendation");
  const { finalRecommendation } = verdict;
  writeWrappedBullets([
    `Selected Architecture: ${finalRecommendation.selectedArchitecture}`,
    `Provisioning Strategy: ${finalRecommendation.selectedProvisioningStrategy}`,
    `Estimated Monthly Cost: ${formatInr(finalRecommendation.estimatedMonthlyCostInr)}/mo`,
    `Main Operational Concern: ${finalRecommendation.mainOperationalConcern}`,
    `Main Financial Advantage: ${finalRecommendation.mainFinancialAdvantage}`,
    `Highest-Priority Security Improvement: ${finalRecommendation.highestPrioritySecurityImprovement}`,
    `Recommended Next Action: ${finalRecommendation.recommendedNextAction}`,
  ]);

  // 9. Assumptions and Limitations
  drawHeading("9", "Assumptions and Limitations");
  writeWrappedBullets([
    ...verdict.assumptionsAndLimitations,
    ...verdict.scalabilityVerdict.simulationLimitations,
  ]);

  const slug = slugifyName(verdict.executiveSummary.workloadName);
  doc.save(`cloudwise-verdict-${slug}.pdf`);
}
