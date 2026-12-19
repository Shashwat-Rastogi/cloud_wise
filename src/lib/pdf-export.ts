import { jsPDF } from "jspdf";
import { STUDENT_META } from "@/config/cloudwise";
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
  drawSectionTitle("4. 24-Hour Elasticity & SLA Simulation");
  const { elasticity } = estimate;
  const savingsLine =
    elasticity.moneySavedPerMonth >= 0
      ? `Monthly Savings vs Fixed Peak: ${formatInr(elasticity.moneySavedPerMonth)}/mo`
      : `Net Standby Cost vs Fixed Peak: ${formatInr(Math.abs(elasticity.moneySavedPerMonth))}/mo`;

  const breachStr =
    elasticity.slaBreachHours.length === 0
      ? "None (0 SLA breach hours)"
      : elasticity.slaBreachHours
          .map((h) => `${String(h).padStart(2, "0")}:00`)
          .join(", ");

  const elasticityLines = [
    `VM Tier Simulated: ${elasticity.instanceLabel} (Effective 70% cap: ${elasticity.effectiveCapacityPerInstance} req/s)`,
    `Daily Instance-Hours: ${elasticity.totalDynamicInstanceHours} dynamic vs ${elasticity.totalFixedInstanceHours} fixed-peak (${elasticity.fixedPeakInstances} peak instances)`,
    `Over-Provisioning Waste Avoided: ${elasticity.overProvisioningWastePercent}% | ${savingsLine}`,
    `SLA Breach Hours (1-hr scale-up delay): ${breachStr}`,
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
    `Optimal Mixed Plan (${mixedPlan.iaasSize.toUpperCase()}): ${mixedPlan.reservedBaseCount} Reserved base instance(s) + On-Demand burst`,
    `Mixed Breakdown: Reserved ${formatInr(mixedPlan.reservedMonthlyCost)} + Burst ${formatInr(mixedPlan.onDemandBurstMonthlyCost)} + Storage ${formatInr(mixedPlan.storageCost)} + Transfer ${formatInr(mixedPlan.transferCost)} = ${formatInr(mixedPlan.totalMonthlyCost)}/mo`,
    `Mixed Plan Savings: ${formatInr(mixedPlan.savingsVsPureOnDemand)} vs Pure On-Demand | ${formatInr(mixedPlan.savingsVsPureReserved)} vs Pure Reserved`,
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
