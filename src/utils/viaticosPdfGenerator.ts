import { jsPDF } from "jspdf";
import { TravelBudget, TravelExpense } from "../types";

function formatShortDate(iso?: string): string {
  if (!iso) return "—";
  const parts = String(iso).slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function calcDaysStay(departure?: string, ret?: string): string {
  if (!departure || !ret) return "—";
  const d1 = new Date(`${departure}T00:00:00`).getTime();
  const d2 = new Date(`${ret}T00:00:00`).getTime();
  if (isNaN(d1) || isNaN(d2) || d2 < d1) return "—";
  return String(Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1);
}

function formatMoney(n: number): string {
  return n.toFixed(2);
}

export function generateViaticosLiquidationPDF(params: {
  budget: TravelBudget;
  expenses: TravelExpense[];
  sellerDni?: string;
  companyName?: string;
}) {
  const { budget, expenses, sellerDni = "—", companyName = "CHOHO PERÚ S.A.C." } = params;

  // Solo comprobantes válidos (Pendiente / Aprobado)
  const validExpenses = [...(expenses || [])]
    .filter((e) => e.approvalStatus !== "Observado" && e.approvalStatus !== "Rechazado")
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 10;
  const contentWidth = pageWidth - margin * 2; // 277mm

  // Encabezado corporativo
  doc.setFont("times", "bolditalic");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(companyName, margin, 12);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(
    "LIQUIDACIÓN DE VIÁTICOS AL INTERIOR DEL PAÍS (transporte, hospedaje, alimentación y otros)",
    pageWidth / 2,
    18,
    { align: "center" }
  );

  // Bloque de metadatos (Izquierda y Derecha)
  let y = 23;
  const rowH = 5.5;

  doc.setFontSize(8);
  doc.setDrawColor(60, 60, 60);
  doc.setLineWidth(0.2);

  // Izquierda: Nombres y apellidos, DNI, N° GV
  const leftLabelW = 32;
  const leftValW = 82;

  const drawMetaCell = (
    x: number,
    cy: number,
    w: number,
    h: number,
    text: string,
    opts?: { bold?: boolean; fill?: [number, number, number]; align?: "left" | "center" | "right"; border?: boolean }
  ) => {
    if (opts?.fill) {
      doc.setFillColor(...opts.fill);
      doc.rect(x, cy, w, h, opts.border === false ? "F" : "FD");
    } else if (opts?.border !== false) {
      doc.rect(x, cy, w, h, "S");
    }
    doc.setFont("helvetica", opts?.bold ? "bold" : "normal");
    doc.setTextColor(15, 23, 42);
    const tx = opts?.align === "center" ? x + w / 2 : opts?.align === "right" ? x + w - 1.5 : x + 1.5;
    doc.text(String(text || ""), tx, cy + h / 2 + 1, {
      align: opts?.align || "left",
      maxWidth: w - 3,
    });
  };

  drawMetaCell(margin, y, leftLabelW, rowH, "Nombres y apellidos:", { bold: true, border: false });
  drawMetaCell(margin + leftLabelW, y, leftValW, rowH, budget.seller || "—", { bold: true, align: "center" });

  drawMetaCell(margin, y + rowH, leftLabelW, rowH, "DNI:", { bold: true, border: false });
  drawMetaCell(margin + leftLabelW, y + rowH, leftValW, rowH, sellerDni || "—", { bold: true, align: "center" });

  drawMetaCell(margin, y + rowH * 2, leftLabelW, rowH, "N° GV", { bold: true, border: false });
  drawMetaCell(margin + leftLabelW, y + rowH * 2, leftValW, rowH, budget.id || "—", {
    bold: true,
    align: "center",
    fill: [254, 240, 138],
  });

  // Derecha: Fecha de liquidación, Destino (De / A), Fecha de salida / retorno, Días de estadía
  const rightX = margin + 150;
  const rightLabelW = 34;
  const rightValW = contentWidth - 150 - rightLabelW; // 93mm

  const liqDate = budget.liquidationDate || new Date().toISOString().slice(0, 10);
  const originTxt = budget.originCity || "Lima";
  const destTxt = budget.destinationCity || budget.notes || "—";
  const stayDays = calcDaysStay(budget.departureDate, budget.returnDate);

  drawMetaCell(rightX, y, rightLabelW, rowH, "Fecha de liquidación", { bold: true });
  drawMetaCell(rightX + rightLabelW, y, rightValW, rowH, formatShortDate(liqDate), { align: "left" });

  drawMetaCell(rightX, y + rowH, rightLabelW, rowH, "Destino :", { bold: true });
  drawMetaCell(
    rightX + rightLabelW,
    y + rowH,
    rightValW / 2,
    rowH,
    `De:  ${originTxt}`,
    { align: "left" }
  );
  drawMetaCell(
    rightX + rightLabelW + rightValW / 2,
    y + rowH,
    rightValW / 2,
    rowH,
    `A:  ${destTxt}`,
    { align: "left" }
  );

  drawMetaCell(rightX, y + rowH * 2, rightLabelW, rowH, "Fecha de salida:", { bold: true });
  drawMetaCell(
    rightX + rightLabelW,
    y + rowH * 2,
    24,
    rowH,
    formatShortDate(budget.departureDate),
    { align: "center" }
  );
  drawMetaCell(rightX + rightLabelW + 24, y + rowH * 2, 34, rowH, "Fecha de retorno:", { bold: true });
  drawMetaCell(
    rightX + rightLabelW + 58,
    y + rowH * 2,
    rightValW - 58,
    rowH,
    formatShortDate(budget.returnDate),
    { align: "center" }
  );

  drawMetaCell(rightX, y + rowH * 3, rightLabelW, rowH, "Días de estadía", { bold: true });
  drawMetaCell(rightX + rightLabelW, y + rowH * 3, rightValW, rowH, stayDays, { align: "center", bold: true });

  y += rowH * 4 + 3;

  // Columnas de la tabla (total = 277mm)
  const cols = [
    { key: "date", label: "Fecha", w: 17 },
    { key: "city", label: "Ciudad", w: 18 },
    { key: "origin", label: "De (Origen)", w: 28 },
    { key: "dest", label: "A (Destino)", w: 24 },
    { key: "doc", label: "N° Doc.", w: 21 },
    { key: "provider", label: "Proveedor", w: 42 },
    { key: "desc", label: "Descripción", w: 31 },
    { key: "transp", label: "Transporte", w: 19 },
    { key: "alim", label: "Alimentación", w: 20 },
    { key: "hosp", label: "Hospedaje", w: 19 },
    { key: "otros", label: "Otros", w: 18 },
    { key: "dayTotal", label: "Total por día S/.", w: 20 },
  ];

  const drawTableHeader = (cy: number) => {
    const headerH = 11;
    doc.setDrawColor(60, 60, 60);
    doc.setLineWidth(0.2);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);

    // Sub-cabecera superior "Importe de gastos" sobre las 4 columnas de gasto
    const amtStartX = margin + cols.slice(0, 7).reduce((s, c) => s + c.w, 0);
    const amtTotalW = cols.slice(7, 11).reduce((s, c) => s + c.w, 0);

    let cx = margin;
    for (let i = 0; i < cols.length; i++) {
      const col = cols[i];
      if (i >= 7 && i <= 10) {
        if (i === 7) {
          doc.setFillColor(217, 234, 211);
          doc.rect(amtStartX, cy, amtTotalW, 5, "FD");
          doc.setTextColor(15, 23, 42);
          doc.text("Importe de gastos", amtStartX + amtTotalW / 2, cy + 3.5, { align: "center" });
        }
        doc.setFillColor(217, 234, 211);
        doc.rect(cx, cy + 5, col.w, headerH - 5, "FD");
        doc.setTextColor(15, 23, 42);
        doc.text(col.label, cx + col.w / 2, cy + 8.8, { align: "center" });
      } else {
        doc.setFillColor(217, 234, 211);
        doc.rect(cx, cy, col.w, headerH, "FD");
        doc.setTextColor(15, 23, 42);
        const lines = doc.splitTextToSize(col.label, col.w - 2) as string[];
        const lineStep = 3.2;
        const startTextY = cy + (headerH - lines.length * lineStep) / 2 + 2.4;
        lines.forEach((ln, li) => {
          doc.text(ln, cx + col.w / 2, startTextY + li * lineStep, { align: "center" });
        });
      }
      cx += col.w;
    }
    return cy + headerH;
  };

  y = drawTableHeader(y);

  // Agrupar totales por fecha
  const dayTotals = new Map<string, number>();
  for (const exp of validExpenses) {
    dayTotals.set(exp.date, (dayTotals.get(exp.date) || 0) + Number(exp.amount || 0));
  }

  let sumTransp = 0;
  let sumAlim = 0;
  let sumHosp = 0;
  let sumOtros = 0;
  let sumMobilityPlan = 0;

  const lineStep = 3.1;
  let prevDate = "";

  for (let idx = 0; idx < validExpenses.length; idx++) {
    const exp = validExpenses[idx];
    const amt = Number(exp.amount || 0);
    const isMobility = Boolean(exp.isMobilityPlan || (exp.category === "Otros" && /pasaje|movilidad|taxi|moto/i.test(exp.notes || "")));
    const isSinFactura = exp.category === "Otros" || exp.series === "S/N";

    let cTransp = 0;
    let cAlim = 0;
    let cHosp = 0;
    let cOtros = 0;

    if (exp.category === "Transporte" || exp.category === "Peaje") {
      cTransp = amt;
      sumTransp += amt;
    } else if (exp.category === "Alimentación") {
      cAlim = amt;
      sumAlim += amt;
    } else if (exp.category === "Hospedaje") {
      cHosp = amt;
      sumHosp += amt;
    } else {
      cOtros = amt;
      sumOtros += amt;
    }

    if (isMobility) {
      sumMobilityPlan += amt;
    }

    const isNewDay = exp.date !== prevDate;
    prevDate = exp.date;
    const daySum = dayTotals.get(exp.date) || 0;

    const city = exp.province || exp.department || "—";
    const docNum = isSinFactura ? "S/F" : `${exp.series}-${exp.number}`;
    const provider = isSinFactura ? "" : exp.companyName;
    const desc = exp.notes || exp.category;

    const values = [
      isNewDay ? formatShortDate(exp.date) : "",
      city,
      exp.originLocation || "",
      exp.destinationLocation || "",
      docNum,
      provider,
      desc,
      cTransp > 0 ? `S/. ${formatMoney(cTransp)}` : "",
      cAlim > 0 ? `S/. ${formatMoney(cAlim)}` : "",
      cHosp > 0 ? `S/. ${formatMoney(cHosp)}` : "",
      cOtros > 0 ? `S/. ${formatMoney(cOtros)}` : "",
      isNewDay ? `S/. ${formatMoney(daySum)}` : "",
    ];

    doc.setFontSize(6.8);
    const wrappedCells = values.map((val, c) =>
      val ? (doc.splitTextToSize(val, cols[c].w - 2.4) as string[]) : []
    );
    const maxLines = Math.max(1, ...wrappedCells.map((lines) => lines.length));
    const dynamicRowH = Math.max(5.8, maxLines * lineStep + 2.4);

    if (y + dynamicRowH > pageHeight - 45) {
      doc.addPage();
      y = 14;
      y = drawTableHeader(y);
      prevDate = exp.date;
    }

    let cx = margin;
    for (let c = 0; c < cols.length; c++) {
      const col = cols[c];
      doc.setDrawColor(90, 90, 90);
      doc.rect(cx, y, col.w, dynamicRowH, "S");

      if (isSinFactura && (c === 4 || c === 6 || (c >= 7 && c <= 10))) {
        doc.setTextColor(185, 28, 28);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.setFont("helvetica", c === 11 && isNewDay ? "bold" : "normal");

      const lines = wrappedCells[c];
      if (lines.length > 0) {
        const isRight = c >= 7;
        const isCenter = c === 0 || c === 4;
        const tx = isRight ? cx + col.w - 1.2 : isCenter ? cx + col.w / 2 : cx + 1.2;
        const startTextY = y + (dynamicRowH - lines.length * lineStep) / 2 + 2.3;
        lines.forEach((ln, li) => {
          doc.text(ln, tx, startTextY + li * lineStep, {
            align: isRight ? "right" : isCenter ? "center" : "left",
          });
        });
      }
      cx += col.w;
    }

    y += dynamicRowH;
  }

  if (validExpenses.length === 0) {
    doc.rect(margin, y, contentWidth, 8, "S");
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("No hay comprobantes registrados para esta liquidación.", pageWidth / 2, y + 5.2, { align: "center" });
    y += 8;
  }

  // Fila TOTAL + Cuadro Resumen
  const totalGeneral = sumTransp + sumAlim + sumHosp + sumOtros;
  const recibidoACuenta = Number(budget.assigned || 0);
  const saldoEmpresa = Math.max(0, recibidoACuenta - totalGeneral);
  const saldoEmpleado = Math.max(0, totalGeneral - recibidoACuenta);

  const leftColsW = cols.slice(0, 7).reduce((s, c) => s + c.w, 0);
  const sumRowH = 5.6;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text("TOTAL", margin + leftColsW - 2, y + 4, { align: "right" });

  const totalsArr = [sumTransp, sumAlim, sumHosp, sumOtros, totalGeneral];
  let tx = margin + leftColsW;
  for (let i = 0; i < 5; i++) {
    const colW = cols[7 + i].w;
    doc.setFillColor(147, 196, 125);
    doc.rect(tx, y, colW, sumRowH, "FD");
    doc.text(`S/.  ${formatMoney(totalsArr[i])}`, tx + colW - 1.2, y + 4, { align: "right" });
    tx += colW;
  }
  y += sumRowH;

  // Cuadro inferior derecho: Planilla movilidad, Recibido a Cuenta, Saldos
  const summaryLabelW = cols[9].w + cols[10].w;
  const summaryValW = cols[11].w;
  const summaryX = margin + cols.slice(0, 9).reduce((s, c) => s + c.w, 0);

  const summaryRows: Array<{ label: string; value: string; fill?: [number, number, number] }> = [
    { label: "Planilla de movilidad", value: `S/.  ${formatMoney(sumMobilityPlan)}`, fill: [254, 240, 138] },
    { label: "Recibido a Cuenta", value: `S/.  ${formatMoney(recibidoACuenta)}`, fill: [147, 196, 125] },
    { label: "Saldo a favor de la Empresa", value: saldoEmpresa > 0 ? `S/.  ${formatMoney(saldoEmpresa)}` : "" },
    { label: "Saldo a favor del Empleado", value: saldoEmpleado > 0 ? `S/.  ${formatMoney(saldoEmpleado)}` : "", fill: saldoEmpleado > 0 ? [254, 226, 226] : undefined },
  ];

  for (const sr of summaryRows) {
    doc.setFillColor(255, 255, 255);
    doc.rect(summaryX, y, summaryLabelW, sumRowH, "S");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(sr.label, summaryX + 1.5, y + 4);

    if (sr.fill) {
      doc.setFillColor(...sr.fill);
      doc.rect(summaryX + summaryLabelW, y, summaryValW, sumRowH, "FD");
    } else {
      doc.rect(summaryX + summaryLabelW, y, summaryValW, sumRowH, "S");
    }
    if (sr.value) {
      doc.setFont("helvetica", "bold");
      doc.text(sr.value, summaryX + summaryLabelW + summaryValW - 1.2, y + 4, { align: "right" });
    }
    y += sumRowH;
  }

  if (budget.status === "Liquidado") {
    const settleLabel =
      budget.settlementType === "DEVOLUCION"
        ? `LIQUIDADO · Devolución (${budget.settlementMethod || "Registrada"}${budget.settlementReference ? ` · Op. ${budget.settlementReference}` : ""})`
        : budget.settlementType === "REEMBOLSO"
        ? `LIQUIDADO · Reembolso (${budget.settlementMethod || "Pagado"}${budget.settlementReference ? ` · Op. ${budget.settlementReference}` : ""})`
        : "LIQUIDADO · Saldo Exacto S/ 0.00";
    doc.setFillColor(219, 234, 254);
    doc.rect(margin, y + 2, contentWidth, 6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(30, 64, 175);
    doc.text(settleLabel, pageWidth / 2, y + 6, { align: "center" });
    y += 9;
  }

  // Firmas al pie
  const sigY = Math.max(y + 18, pageHeight - 20);
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.3);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  doc.line(margin + 25, sigY, margin + 100, sigY);
  doc.text("Firma del Trabajador", margin + 62.5, sigY + 4.5, { align: "center" });

  doc.line(margin + 145, sigY, margin + 225, sigY);
  doc.text("Firma del que autoriza", margin + 185, sigY + 4.5, { align: "center" });

  doc.save(`Liquidacion_Viatico_${budget.id}_${budget.seller.replace(/\s+/g, "_")}.pdf`);
}
