import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const NODE_TYPE_LABELS = {
  current: "Current",
  future: "Future Risk",
  high_cost: "High Cost Risk",
  intervention: "Intervention",
};

const INTERVENTION_LABELS = {
  metformin: "Metformin",
  sglt2_inhibitor: "SGLT2 inhibitor",
  statin: "Statin therapy",
  ace_inhibitor: "ACE inhibitor",
  arb: "ARB therapy",
  ccb: "Calcium channel blocker",
  beta_blocker: "Beta blocker",
  alpha_blocker: "Alpha blocker",
  diuretic: "Diuretic therapy",
  glp1_agonist: "GLP-1 agonist",
  ssri: "Antidepressant (SSRI)",
  anticoagulant: "Anticoagulant therapy",
  ppi: "Proton pump inhibitor",
  bronchodilator: "Bronchodilator therapy",
  lifestyle_change: "Lifestyle changes",
};

const COLORS = {
  pink: [232, 84, 142],
  deepPink: [157, 23, 77],
  amber: [234, 179, 8],
  green: [34, 197, 94],
  slate: [55, 65, 81],
  muted: [107, 114, 128],
  faint: [229, 231, 235],
};

function money(v) {
  if (v == null || isNaN(v)) return "—";
  return `$${Math.round(v).toLocaleString()}`;
}

function pct(v) {
  if (v == null || isNaN(v)) return "—";
  return `${(v * 100).toFixed(1)}%`;
}

function title(s) {
  if (!s) return "";
  return s
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function firstLabelLine(label, id) {
  if (!label) return id || "";
  return label.split("\n")[0];
}

function chatDisplayName(chat) {
  if (chat?.customName) return chat.customName;
  if (chat?.profile) {
    const { age, sex, conditions } = chat.profile;
    const parts = [];
    if (age) parts.push(`${age}${sex || ""}`);
    if (conditions?.length) parts.push(conditions.slice(0, 3).map(title).join(", "));
    if (parts.length) return parts.join(" - ");
  }
  const firstUser = chat?.messages?.find((m) => m.role === "user");
  if (firstUser?.text) {
    return firstUser.text.length > 60
      ? firstUser.text.slice(0, 57) + "..."
      : firstUser.text;
  }
  return "Care Pathway";
}

function filenameFor(chat) {
  const safe = chatDisplayName(chat)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "pathway";
  const d = new Date();
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `lotus-${safe}-${iso}.pdf`;
}

// Draw a section heading. Returns new y position after the heading.
function sectionHeading(doc, text, y) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.deepPink);
  doc.text(text, 40, y);
  doc.setDrawColor(...COLORS.pink);
  doc.setLineWidth(0.6);
  doc.line(40, y + 3, 555, y + 3);
  doc.setTextColor(...COLORS.slate);
  return y + 18;
}

function ensureSpace(doc, y, needed = 60) {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - 40) {
    doc.addPage();
    return 50;
  }
  return y;
}

export default function exportChatPdf(chat) {
  if (!chat) return;

  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const pageWidth = doc.internal.pageSize.getWidth();

  const name = chatDisplayName(chat);
  const createdAt = chat.createdAt ? new Date(chat.createdAt) : null;
  const updatedAt = chat.updatedAt ? new Date(chat.updatedAt) : null;
  const generatedAt = new Date();

  // --- Header ---
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...COLORS.deepPink);
  doc.text("Lotus Care Pathway Report", 40, 60);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...COLORS.muted);
  doc.text(name, 40, 80);

  const metaParts = [];
  if (createdAt) metaParts.push(`Created ${createdAt.toLocaleDateString()}`);
  if (updatedAt) metaParts.push(`Updated ${updatedAt.toLocaleDateString()}`);
  metaParts.push(`Generated ${generatedAt.toLocaleString()}`);
  doc.setFontSize(9);
  doc.text(metaParts.join("  ·  "), 40, 96);

  // Accent line
  doc.setDrawColor(...COLORS.pink);
  doc.setLineWidth(1.5);
  doc.line(40, 108, pageWidth - 40, 108);

  let y = 130;

  // --- Profile ---
  const profile = chat.profile;
  if (profile) {
    y = sectionHeading(doc, "Profile", y);
    const rows = [];
    if (profile.age) rows.push(["Age", String(profile.age)]);
    if (profile.sex) rows.push(["Sex", profile.sex]);
    if (profile.insurance_type) rows.push(["Plan Type", profile.insurance_type]);
    if (profile.deductible != null) rows.push(["Deductible", money(profile.deductible)]);
    if (profile.coinsurance != null)
      rows.push(["Coinsurance", `${Math.round((profile.coinsurance || 0) * 100)}%`]);
    if (profile.oop_max != null) rows.push(["Out-of-pocket max", money(profile.oop_max)]);
    if (profile.conditions?.length) {
      rows.push([
        "Confirmed conditions",
        profile.conditions.map(title).join(", "),
      ]);
    }

    if (rows.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [],
        body: rows,
        theme: "plain",
        styles: { fontSize: 10, cellPadding: { top: 3, right: 6, bottom: 3, left: 0 }, textColor: COLORS.slate },
        columnStyles: {
          0: { fontStyle: "bold", textColor: COLORS.muted, cellWidth: 140 },
          1: { textColor: COLORS.slate },
        },
        margin: { left: 40, right: 40 },
      });
      y = doc.lastAutoTable.finalY + 16;
    }
  }

  const graph = chat.graph;
  const nodes = graph?.nodes || [];
  const currents = nodes.filter((n) => n.node_type === "current" || n.id?.startsWith("suspected_"));
  const futures = nodes.filter((n) => n.node_type === "future");
  const highCosts = nodes.filter((n) => n.node_type === "high_cost");
  const risks = [...futures, ...highCosts].sort(
    (a, b) => (b.probability || 0) - (a.probability || 0),
  );

  // --- 5-Year Cost Summary ---
  if (graph) {
    y = ensureSpace(doc, y, 80);
    y = sectionHeading(doc, "5-Year Cost Summary", y);

    const cards = [
      ["Total Cost", money(graph.total_5yr_cost)],
      ["Total Out-of-Pocket", money(graph.total_5yr_oop)],
      ["Total Rx Drug Cost", money(graph.total_5yr_drug_cost || 0)],
    ];

    const cardWidth = (pageWidth - 80 - 20) / 3;
    const cardHeight = 52;
    cards.forEach(([label, value], i) => {
      const x = 40 + i * (cardWidth + 10);
      doc.setDrawColor(...COLORS.faint);
      doc.setFillColor(253, 246, 248);
      doc.roundedRect(x, y, cardWidth, cardHeight, 6, 6, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(16);
      doc.setTextColor(...COLORS.deepPink);
      doc.text(value, x + 12, y + 24);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(...COLORS.muted);
      doc.text(label, x + 12, y + 42);
    });
    y += cardHeight + 18;
  }

  // --- Current Conditions ---
  if (currents.length > 0) {
    y = ensureSpace(doc, y, 80);
    y = sectionHeading(doc, "Current Conditions", y);
    autoTable(doc, {
      startY: y,
      head: [["Condition", "Annual Cost", "Out-of-Pocket"]],
      body: currents.map((n) => [
        firstLabelLine(n.label, n.id),
        money(n.annual_cost),
        money(n.oop_estimate),
      ]),
      theme: "striped",
      styles: { fontSize: 10, cellPadding: 6 },
      headStyles: { fillColor: COLORS.pink, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [253, 246, 248] },
      margin: { left: 40, right: 40 },
    });
    y = doc.lastAutoTable.finalY + 16;
  }

  // --- Active Interventions ---
  const interventions = chat.interventions || [];
  if (interventions.length > 0) {
    y = ensureSpace(doc, y, 60);
    y = sectionHeading(doc, "Active Interventions", y);
    autoTable(doc, {
      startY: y,
      head: [["Intervention"]],
      body: interventions.map((k) => [INTERVENTION_LABELS[k] || title(k)]),
      theme: "striped",
      styles: { fontSize: 10, cellPadding: 6 },
      headStyles: { fillColor: COLORS.green, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [240, 253, 244] },
      margin: { left: 40, right: 40 },
    });
    y = doc.lastAutoTable.finalY + 16;
  }

  // --- Associated Risks ---
  if (risks.length > 0) {
    y = ensureSpace(doc, y, 80);
    y = sectionHeading(doc, "Associated Risks", y);
    autoTable(doc, {
      startY: y,
      head: [["Condition", "Type", "Probability", "Onset Year", "Annual Cost", "Out-of-Pocket"]],
      body: risks.map((n) => [
        firstLabelLine(n.label, n.id),
        NODE_TYPE_LABELS[n.node_type] || n.node_type,
        pct(n.probability),
        n.year ? `Year ${n.year}` : "—",
        money(n.annual_cost),
        money(n.oop_estimate),
      ]),
      theme: "striped",
      styles: { fontSize: 9.5, cellPadding: 5 },
      headStyles: { fillColor: COLORS.pink, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [253, 246, 248] },
      columnStyles: {
        2: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right" },
      },
      margin: { left: 40, right: 40 },
    });
    y = doc.lastAutoTable.finalY + 16;
  }

  // --- Year-by-Year OOP Projection ---
  if (graph && currents.length > 0) {
    const baseOop = currents.reduce((s, n) => s + (n.oop_estimate || 0), 0);
    const yearly = [0, 0, 0, 0, 0];
    for (let yr = 1; yr <= 5; yr++) {
      yearly[yr - 1] = baseOop;
      for (const n of risks) {
        if ((n.year || 1) <= yr) {
          yearly[yr - 1] += (n.oop_estimate || 0) * (n.probability || 0);
        }
      }
    }

    if (yearly.some((v) => v > 0)) {
      y = ensureSpace(doc, y, 80);
      y = sectionHeading(doc, "Projected Annual Out-of-Pocket", y);
      autoTable(doc, {
        startY: y,
        head: [["Year 1", "Year 2", "Year 3", "Year 4", "Year 5"]],
        body: [yearly.map((v) => money(v))],
        theme: "grid",
        styles: { fontSize: 10, cellPadding: 6, halign: "center" },
        headStyles: { fillColor: COLORS.amber, textColor: [255, 255, 255], fontStyle: "bold" },
        margin: { left: 40, right: 40 },
      });
      y = doc.lastAutoTable.finalY + 16;
    }
  }

  // Footer on every page
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.muted);
    const footerY = doc.internal.pageSize.getHeight() - 24;
    doc.text(
      "Lotus Care Pathway Report · Projections are model estimates, not medical advice.",
      40,
      footerY,
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 40, footerY, { align: "right" });
  }

  doc.save(filenameFor(chat));
}
