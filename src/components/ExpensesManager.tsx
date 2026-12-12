import React, { useState, useEffect } from "react";
import { Receipt, Plus, ShieldCheck, ShieldAlert, CheckCircle2, Clock, Image as ImageIcon, Search, Download, Eye, FileText, Check, X, RefreshCw, Filter, DollarSign, Sparkles, UploadCloud, Wallet, Calendar, MapPin, Camera } from "lucide-react";
import { TravelExpense } from "../types";
import { parseSunatInvoiceXml } from "../utils/sunatXmlParser";
import { compressAndResizeImage } from "../utils/imageOptimizer";
import {
  PERU_DEPARTMENTS,
  getProvincesByDepartment,
  getDistrictsByProvince,
  formatExpenseLocation
} from "../utils/ubigeoPeru";

interface ExpensesManagerProps {
  expensesList: TravelExpense[];
  onAddExpense: (expense: Omit<TravelExpense, "id">) => Promise<void>;
  onUpdateExpenseStatus: (id: string, approvalStatus: 'Pendiente' | 'Aprobado' | 'Observado' | 'Rechazado') => Promise<void>;
  currentUserName: string;
  currentUserRole?: string;
  currentUserEmail?: string;
  travelBudgets?: import('../types').TravelBudget[];
}

const SHOW_XML_AUTOFILL = false;

const getTodayLocalDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function ExpensesManager({
  expensesList,
  onAddExpense,
  onUpdateExpenseStatus,
  currentUserName,
  currentUserRole,
  currentUserEmail,
  travelBudgets
}: ExpensesManagerProps) {
  // Form states
  const [category, setCategory] = useState<TravelExpense['category']>("Alimentación");
  const [docType, setDocType] = useState<TravelExpense['docType']>("Factura");
  const [issueDate, setIssueDate] = useState<string>(getTodayLocalDate);
  const [zone, setZone] = useState("");
  const [department, setDepartment] = useState("");
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [rucIssuer, setRucIssuer] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [series, setSeries] = useState("");
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState<number | "">("");
  const [notes, setNotes] = useState("");
  const [originLocation, setOriginLocation] = useState("");
  const [destinationLocation, setDestinationLocation] = useState("");
  const [isMobilityPlan, setIsMobilityPlan] = useState(false);
  const [receiptImage, setReceiptImage] = useState<string | undefined>(undefined);
  const [xmlFileName, setXmlFileName] = useState<string | null>(null);
  const [isDraggingXml, setIsDraggingXml] = useState(false);

  // Verification & Loader states
  const [isLookingUpRuc, setIsLookingUpRuc] = useState(false);
  const [rucSunatState, setRucSunatState] = useState<string | null>(null);
  const [isValidatingSunat, setIsValidatingSunat] = useState(false);
  const [sunatValidationResult, setSunatValidationResult] = useState<{
    valid: boolean;
    sunatStatus: 'ACEPTADO' | 'RECHAZADO' | 'PENDIENTE';
    message: string;
    companyName?: string;
    condition?: string;
    state?: string;
    isDuplicate?: boolean;
    duplicateDetails?: string;
  } | null>(null);

  // Modal / Filter states
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formSuccess, setFormSuccess] = useState("");
  const [selectedBudgetId, setSelectedBudgetId] = useState<string>("");

  const availableProvinces = getProvincesByDepartment(department);
  const availableDistricts = getDistrictsByProvince(department, province);

  const roleLower = (currentUserRole || "").toLowerCase();
  const isFinanceOrAdmin =
    roleLower.includes("admin") ||
    roleLower.includes("finanz") ||
    roleLower.includes("contab") ||
    roleLower.includes("tesor") ||
    roleLower.includes("geren") ||
    roleLower.includes("supervis") ||
    roleLower.includes("jefe");

  // Handle XML File from electronic invoice
  const handleXmlFileUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".xml")) {
      alert("Por favor selecciona un archivo con formato .xml correspondiente a la factura electrónica.");
      return;
    }
    try {
      const xmlContent = await file.text();
      const parsed = parseSunatInvoiceXml(xmlContent);

      setDocType(parsed.docType as any);
      if (parsed.issueDate) {
        setIssueDate(parsed.issueDate);
      }
      setSeries(parsed.series);
      setNumber(parsed.number);
      setRucIssuer(parsed.rucIssuer);
      setCompanyName(parsed.companyName);
      setAmount(parsed.totalAmount);
      setNotes(parsed.description);
      setXmlFileName(file.name);

      if (parsed.suggestedCategory === "Combustible" || parsed.suggestedCategory === "Movilidad") {
        setCategory("Transporte");
      } else if (parsed.suggestedCategory === "Alimentación") {
        setCategory("Alimentación");
      } else if (parsed.suggestedCategory === "Peaje") {
        setCategory("Peaje");
      } else if (parsed.suggestedCategory === "Mantenimiento") {
        setCategory("Mantenimiento");
      }

      // Auto validate SUNAT
      setIsValidatingSunat(true);
      setSunatValidationResult(null);
      try {
        const res = await fetch("/api/expenses/validate-sunat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ruc: parsed.rucIssuer,
            series: parsed.series,
            number: parsed.number,
            amount: parsed.totalAmount,
            docType: parsed.docType
          })
        });
        const data = await res.json();
        setSunatValidationResult(data);
      } catch (err) {
        console.error(err);
      } finally {
        setIsValidatingSunat(false);
      }
    } catch (err: any) {
      alert(err?.message || "No se pudo leer el archivo XML.");
    }
  };

  // Handle Receipt photo selection or direct mobile camera capture (with compression)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressAndResizeImage(file, 1280, 0.78);
      setReceiptImage(compressed);
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => {
        setReceiptImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    } finally {
      e.target.value = "";
    }
  };

  // Consulta rápida de Razón Social al completar los 11 dígitos del RUC
  const handleLookupRucName = async (rucToQuery: string) => {
    const cleanRuc = (rucToQuery || "").trim();
    if (!/^(10|15|16|17|20)\d{9}$/.test(cleanRuc)) return;
    setIsLookingUpRuc(true);
    try {
      const res = await fetch(`/api/sunat/${cleanRuc}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.businessName) {
          setCompanyName(data.businessName);
        }
        if (data?.state) {
          setRucSunatState(String(data.state).toUpperCase());
        }
      }
    } catch {
      // ignore silent lookup failure
    } finally {
      setIsLookingUpRuc(false);
    }
  };

  // SUNAT Receipt Online Verification (requiere RUC + Serie + Número + Monto completos)
  const isReadyToValidateSunat =
    /^(10|15|16|17|20)\d{9}$/.test((rucIssuer || "").trim()) &&
    series.trim().length > 0 &&
    number.trim().length > 0 &&
    Number(amount) > 0;

  const handleValidateSunat = async () => {
    const cleanRuc = (rucIssuer || "").trim();
    if (!/^(10|15|16|17|20)\d{9}$/.test(cleanRuc)) {
      setSunatValidationResult({
        valid: false,
        sunatStatus: "RECHAZADO",
        message: "El RUC debe tener 11 dígitos y comenzar con 10, 15, 16, 17 o 20."
      });
      return;
    }

    if (!series.trim() || !number.trim() || !amount || Number(amount) <= 0) {
      setSunatValidationResult({
        valid: false,
        sunatStatus: "RECHAZADO",
        message: "Complete Serie, Número y Monto mayor a 0 antes de validar el comprobante."
      });
      return;
    }

    setIsValidatingSunat(true);
    setSunatValidationResult(null);

    try {
      const res = await fetch("/api/expenses/validate-sunat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ruc: cleanRuc,
          series: series.trim().toUpperCase(),
          number: number.trim(),
          amount: Number(amount),
          docType,
          issueDate
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setSunatValidationResult({
          valid: false,
          sunatStatus: "RECHAZADO",
          message: data?.error || "No se pudo validar el comprobante en SUNAT."
        });
        return;
      }
      setSunatValidationResult(data);
      if (data.state) {
        setRucSunatState(String(data.state).toUpperCase());
      }
      if (data.companyName) {
        setCompanyName(data.companyName);
      }
    } catch (err) {
      console.error("Error al validar comprobante en SUNAT:", err);
      setSunatValidationResult({
        valid: false,
        sunatStatus: 'RECHAZADO',
        message: "Error de conexión con el servicio validación SUNAT. Por favor intente más tarde."
      });
    } finally {
      setIsValidatingSunat(false);
    }
  };

  // Form Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isOtros = category === "Otros";
    if ((!isOtros && !rucIssuer.trim()) || !amount || Number(amount) <= 0) return;
    if (!department || !province || !district) {
      alert("Por favor complete la ubicación del gasto: Departamento, Provincia y Distrito.");
      return;
    }
    if (isOtros && !notes.trim()) {
      alert("Por favor ingrese el detalle del gasto (ej. Pasajes, movilidad local).");
      return;
    }

    if (!isOtros && isRucBaja) {
      alert(`No se puede registrar el comprobante: el RUC ${rucIssuer.trim()} se encuentra en estado ${effectiveRucState} en SUNAT.`);
      return;
    }

    // Validar duplicidad por mismo emisor (RUC + Serie + Número normalizado)
    if (!isOtros) {
      const cleanRuc = rucIssuer.trim();
      const cleanSeries = (series.trim() || "F001").toUpperCase();
      const cleanNum = (number.trim() || "0001").replace(/^0+/, "") || "0";
      const dup = (expensesList || []).find((ex) => {
        if (!ex || ex.approvalStatus === "Observado" || ex.approvalStatus === "Rechazado") return false;
        const exRuc = (ex.rucIssuer || "").trim();
        const exSeries = (ex.series || "").trim().toUpperCase();
        const exNum = (ex.number || "").trim().replace(/^0+/, "") || "0";
        return exRuc === cleanRuc && exSeries === cleanSeries && exNum === cleanNum;
      });
      if (dup) {
        alert(`Comprobante duplicado: el RUC ${cleanRuc} con ${dup.series}-${dup.number} ya fue registrado (${dup.id}) por ${dup.advisor}.`);
        return;
      }
    }

    const isOverBudget = Boolean(
      myAssignedBudgets.length > 0 &&
      selectedBudget &&
      Number(amount) > selectedBudget.balance
    );
    const excessAmount = isOverBudget && selectedBudget
      ? Number(amount) - selectedBudget.balance
      : 0;
    const prevBalance = selectedBudget ? selectedBudget.balance : 0;

    setIsSubmitting(true);

    const payload: Omit<TravelExpense, "id"> = {
      advisor: currentUserName,
      date: issueDate || getTodayLocalDate(),
      category,
      docType: isOtros ? "Ticket" : docType,
      rucIssuer: isOtros ? "00000000000" : rucIssuer,
      companyName: isOtros ? (notes.trim().slice(0, 80) || "Otros Gastos / Pasajes") : (companyName || `Emisor RUC ${rucIssuer}`),
      series: isOtros ? "S/N" : (series.toUpperCase() || "F001"),
      number: isOtros ? String(Date.now()).slice(-6) : (number || "0001"),
      amount: Number(amount),
      receiptImage: isOtros ? undefined : (receiptImage || "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=500"),
      sunatStatus: isOtros ? "PENDIENTE" : (sunatValidationResult?.sunatStatus || "ACEPTADO"),
      approvalStatus: "Pendiente",
      notes,
      budgetId: selectedBudget?.id || undefined,
      zone: zone.trim(),
      department,
      province,
      district,
      originLocation: originLocation.trim() || undefined,
      destinationLocation: destinationLocation.trim() || undefined,
      isMobilityPlan: isOtros ? isMobilityPlan : false
    };

    try {
      await onAddExpense(payload);
    } catch (err: any) {
      setIsSubmitting(false);
      alert(err?.message || "No se pudo registrar el comprobante.");
      return;
    }

    // Reset Form
    setIssueDate(getTodayLocalDate());
    setZone("");
    setDepartment("");
    setProvince("");
    setDistrict("");
    setRucIssuer("");
    setRucSunatState(null);
    setCompanyName("");
    setSeries("");
    setNumber("");
    setAmount("");
    setNotes("");
    setOriginLocation("");
    setDestinationLocation("");
    setIsMobilityPlan(false);
    setReceiptImage(undefined);
    setXmlFileName(null);
    setSunatValidationResult(null);
    setIsSubmitting(false);

    setFormSuccess(
      isOverBudget
        ? `¡Sustento registrado! Aviso: excediste el monto total del viático asignado en S/ ${excessAmount.toFixed(2)} (saldo previo: S/ ${prevBalance.toFixed(2)}).`
        : "¡Sustento de viático registrado y enviado a aprobación!"
    );
    setTimeout(() => setFormSuccess(""), 5500);
  };

  const effectiveRucState = (rucSunatState || sunatValidationResult?.state || "").toUpperCase();
  const isRucBaja = category !== "Otros" && effectiveRucState.includes("BAJA");

  const safeExpenses = Array.isArray(expensesList) ? expensesList : [];
  // Si no es Admin/Finanzas, filtrar estrictamente solo los comprobantes del vendedor logueado
  const visibleExpenses = isFinanceOrAdmin
    ? safeExpenses
    : safeExpenses.filter(
        (e) => e && (e.advisor || "").trim().toLowerCase() === (currentUserName || "").trim().toLowerCase()
      );

  // Metrics
  const totalRendido = visibleExpenses.reduce((acc, curr) => acc + curr.amount, 0);
  const totalAprobado = visibleExpenses.filter(e => e.approvalStatus === "Aprobado").reduce((acc, curr) => acc + curr.amount, 0);
  const totalPendiente = visibleExpenses.filter(e => e.approvalStatus === "Pendiente").reduce((acc, curr) => acc + curr.amount, 0);
  const validadosCount = visibleExpenses.filter(e => e.sunatStatus === "ACEPTADO").length;

  // Presupuestos de viáticos independientes asignados al vendedor actual
  const normalizeText = (s: string) =>
    (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

  const allSellerBudgets = (travelBudgets || []).filter((b) => {
    if (b.status === "Anulado") return false;
    const matchEmail = currentUserEmail && b.sellerEmail && b.sellerEmail.toLowerCase() === currentUserEmail.toLowerCase();
    const matchName = normalizeText(b.seller || "") === normalizeText(currentUserName || "");
    return matchEmail || matchName;
  });

  const rawMyBudgets = allSellerBudgets.filter((b) => b.status !== "Liquidado");
  const myLiquidatedBudgets = allSellerBudgets.filter((b) => b.status === "Liquidado");

  const myAssignedBudgets = rawMyBudgets.map((b) => {
    const isSingle = rawMyBudgets.length === 1;
    const budgetExpenses = visibleExpenses.filter((e) => {
      if (e.approvalStatus === "Observado" || e.approvalStatus === "Rechazado") return false;
      if (e.budgetId) return e.budgetId === b.id;
      return isSingle;
    });
    const spent = budgetExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const assignedAmt = Number(b.assigned || 0);
    const balance = assignedAmt - spent;
    const daysRemaining = b.dueDate
      ? Math.ceil((new Date(b.dueDate + "T23:59:59").getTime() - Date.now()) / (1000 * 60 * 60 * 24))
      : null;
    return { ...b, assigned: assignedAmt, spent, balance, daysRemaining };
  });

  useEffect(() => {
    if (myAssignedBudgets.length > 0 && !myAssignedBudgets.some((b) => b.id === selectedBudgetId)) {
      setSelectedBudgetId(myAssignedBudgets[0].id);
    }
  }, [myAssignedBudgets.length, selectedBudgetId]);

  const selectedBudget =
    myAssignedBudgets.find((b) => b.id === selectedBudgetId) || myAssignedBudgets[0] || null;

  const myTotalAssigned = selectedBudget ? selectedBudget.assigned : 0;
  const myTotalSpent = selectedBudget ? selectedBudget.spent : 0;
  const myBalance = selectedBudget ? selectedBudget.balance : 0;
  const activeBudgetWithDeadline = selectedBudget;
  const daysRemaining = selectedBudget ? selectedBudget.daysRemaining : null;

  // Filtered List (ordenado por fecha de emisión descendente)
  const filteredExpenses = visibleExpenses
    .filter(item => {
      if (!item) return false;
      const matchesStatus = statusFilter === "all" || item.approvalStatus === statusFilter;
      const matchesCategory = categoryFilter === "all" || item.category === categoryFilter;
      const search = (searchTerm || "").toLowerCase();
      const company = (item.companyName || "").toLowerCase();
      const ruc = item.rucIssuer || "";
      const advisor = (item.advisor || "").toLowerCase();
      const id = (item.id || "").toLowerCase();
      const locationText = formatExpenseLocation(item).toLowerCase();
      const matchesSearch = company.includes(search) ||
                            ruc.includes(searchTerm) ||
                            advisor.includes(search) ||
                            id.includes(search) ||
                            locationText.includes(search);
      return matchesStatus && matchesCategory && matchesSearch;
    })
    .sort((a, b) => {
      const dateCmp = (b.date || "").localeCompare(a.date || "");
      if (dateCmp !== 0) return dateCmp;
      return (b.id || "").localeCompare(a.id || "");
    });

  return (
    <div className="space-y-4 text-left">
      {/* KPI Cards (Only for Finance and Management roles) */}
      {isFinanceOrAdmin && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 shadow-xs">
            <span className="text-xs text-ink-subtle font-bold uppercase block">TOTAL RENDIDO</span>
            <span className="text-lg font-extrabold font-mono text-ink mt-1 block">
              S/ {totalRendido.toFixed(2)}
            </span>
            <span className="text-xs text-ink-subtle mt-1 block font-mono">{expensesList.length} Comprobantes</span>
          </div>

          <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 shadow-xs">
            <span className="text-xs text-warning-fg font-bold uppercase block">PENDIENTE DE APROBACIÓN</span>
            <span className="text-lg font-extrabold font-mono text-warning-fg mt-1 block">
              S/ {totalPendiente.toFixed(2)}
            </span>
            <span className="text-xs text-warning-fg/80 mt-1 block font-mono">En revisión por finanzas</span>
          </div>

          <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 shadow-xs">
            <span className="text-xs text-success-fg font-bold uppercase block">APROBADO POR FINANZAS</span>
            <span className="text-lg font-extrabold font-mono text-success-fg mt-1 block">
              S/ {totalAprobado.toFixed(2)}
            </span>
            <span className="text-xs text-success-fg/80 mt-1 block font-mono">Fondos validados</span>
          </div>

          <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 shadow-xs">
            <span className="text-xs text-brand-fg font-bold uppercase block">VALIDEZ SUNAT</span>
            <span className="text-lg font-extrabold font-mono text-brand-fg mt-1 block">
              {expensesList.length > 0 ? Math.round((validadosCount / expensesList.length) * 100) : 100}%
            </span>
            <span className="text-xs text-ink-subtle mt-1 block font-mono">{validadosCount} de {expensesList.length} Validados</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Form Panel: Register new expense (Columna izquierda arriba, compacto sin scroll) */}
        <div className="lg:col-span-5 xl:col-span-4 bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 shadow-xs space-y-3">
          <h4 className="font-extrabold text-sm text-ink font-display pb-2.5 border-b border-line flex items-center gap-2">
            <Plus className="w-4 h-4 text-brand-fg" />
            Registrar Comprobante de Viático
          </h4>

          {/* Quick XML Upload Zone (Oculto temporalmente por solicitud del usuario) */}
          {SHOW_XML_AUTOFILL && category !== "Otros" && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingXml(true);
            }}
            onDragLeave={() => setIsDraggingXml(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingXml(false);
              const files = e.dataTransfer.files;
              if (files && files[0]) {
                handleXmlFileUpload(files[0]);
              }
            }}
            className={`p-3 border border-dashed rounded-xl flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
              isDraggingXml ? "border-brand bg-brand-soft/40" : "border-brand/40 bg-brand-soft/10 hover:bg-brand-soft/20"
            }`}
          >
            <label htmlFor="sales-xml-input" className="cursor-pointer flex items-center gap-2 w-full">
              <Sparkles className="w-4 h-4 text-brand-fg shrink-0" />
              <div className="flex-1 text-left min-w-0">
                <div className="font-bold text-ink truncate">
                  {xmlFileName ? `XML: ${xmlFileName}` : "Rellenar con Factura XML (UBL 2.1)"}
                </div>
                <div className="text-micro text-ink-subtle truncate">
                  Arrastra tu factura electrónica para autocompletar
                </div>
              </div>
              <input
                type="file"
                id="sales-xml-input"
                accept=".xml"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files;
                  if (files && files[0]) {
                    handleXmlFileUpload(files[0]);
                  }
                }}
              />
            </label>
          </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {myAssignedBudgets.length > 1 && (
              <div className="space-y-1">
                <label className="text-xs text-ink-muted font-semibold uppercase block">Viático / Asignación a Rendir</label>
                <select
                  value={selectedBudgetId}
                  onChange={(e) => setSelectedBudgetId(e.target.value)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink font-semibold focus-visible:outline-none min-h-[40px]"
                >
                  {myAssignedBudgets.map((b, idx) => (
                    <option key={b.id} value={b.id}>
                      #{idx + 1} {b.notes ? `${b.notes} — ` : `${b.id} — `}Saldo: S/ {b.balance.toFixed(2)} (de S/ {b.assigned.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={`grid grid-cols-1 ${category === "Otros" ? "" : "sm:grid-cols-2"} gap-3`}>
              <div className="space-y-1 min-w-0">
                <label className="text-xs text-ink-muted font-semibold uppercase block truncate">Categoría</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink font-semibold focus-visible:outline-none min-h-[40px] truncate"
                >
                  <option value="Alimentación">🍔 Alimentación</option>
                  <option value="Hospedaje">🏨 Hospedaje</option>
                  <option value="Transporte">🚗 Transporte / Combust.</option>
                  <option value="Peaje">🛣️ Peaje</option>
                  <option value="Mantenimiento">🔧 Mantenimiento</option>
                  <option value="Otros">📦 Otros Gastos</option>
                </select>
              </div>

              {category !== "Otros" && (
              <div className="space-y-1 min-w-0">
                <label className="text-xs text-ink-muted font-semibold uppercase block truncate">Tipo Comprobante</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as any)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink font-semibold focus-visible:outline-none min-h-[40px] truncate"
                >
                  <option value="Factura">Factura Electrónica</option>
                  <option value="Boleta">Boleta de Venta</option>
                  <option value="Ticket">Ticket / Peaje</option>
                </select>
              </div>
              )}
            </div>

            {/* Fecha de Emisión / Registro */}
            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-brand-fg" />
                <span>{category === "Otros" ? "Fecha de Emisión / Gasto" : "Fecha de Emisión del Comprobante"}</span>
              </label>
              <input
                type="date"
                value={issueDate}
                max={getTodayLocalDate()}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2 text-xs text-ink font-mono focus-visible:outline-none min-h-[40px]"
                required
              />
            </div>

            {/* Ubicación del Gasto: Zona + Ubigeo Oficial Perú (Departamento, Provincia, Distrito) */}
            <div className="p-3 rounded-xl bg-surface-2/40 border border-line/70 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-ink uppercase">
                <MapPin className="w-3.5 h-3.5 text-brand-fg shrink-0" />
                <span>Ubicación del Gasto</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block truncate">Zona (Opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej. Zona Norte / Selva Central"
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                    className="w-full bg-surface border border-line/70 focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none min-h-[38px]"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block truncate">Departamento</label>
                  <select
                    value={department}
                    onChange={(e) => {
                      setDepartment(e.target.value);
                      setProvince("");
                      setDistrict("");
                    }}
                    className="w-full bg-surface border border-line/70 focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-2.5 py-2 text-xs text-ink font-semibold focus-visible:outline-none min-h-[38px] truncate"
                    required
                  >
                    <option value="">Seleccionar...</option>
                    {PERU_DEPARTMENTS.map((dep) => (
                      <option key={dep} value={dep}>
                        {dep}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block truncate">Provincia</label>
                  <select
                    value={province}
                    onChange={(e) => {
                      setProvince(e.target.value);
                      setDistrict("");
                    }}
                    disabled={!department}
                    className="w-full bg-surface border border-line/70 focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-2.5 py-2 text-xs text-ink font-semibold focus-visible:outline-none min-h-[38px] truncate disabled:opacity-50 disabled:cursor-not-allowed"
                    required
                  >
                    <option value="">{department ? "Seleccionar..." : "Elige dpto..."}</option>
                    {availableProvinces.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block truncate">Distrito</label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    disabled={!province}
                    className="w-full bg-surface border border-line/70 focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-2.5 py-2 text-xs text-ink font-semibold focus-visible:outline-none min-h-[38px] truncate disabled:opacity-50 disabled:cursor-not-allowed"
                    required
                  >
                    <option value="">{province ? "Seleccionar..." : "Elige prov..."}</option>
                    {availableDistricts.map((dist) => (
                      <option key={dist} value={dist}>
                        {dist}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {category === "Otros" ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] text-ink-muted font-semibold uppercase block">De (Origen - Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej. Aeropuerto Callao"
                      value={originLocation}
                      onChange={(e) => setOriginLocation(e.target.value)}
                      className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-ink-muted font-semibold uppercase block">A (Destino - Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej. Domicilio / Hotel"
                      value={destinationLocation}
                      onChange={(e) => setDestinationLocation(e.target.value)}
                      className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-ink font-semibold cursor-pointer bg-surface-2/60 px-3 py-2 rounded-xl border border-line/60">
                  <input
                    type="checkbox"
                    checked={isMobilityPlan}
                    onChange={(e) => setIsMobilityPlan(e.target.checked)}
                    className="rounded border-line text-brand focus:ring-brand"
                  />
                  <span>Incluir en Planilla de Movilidad (S/F)</span>
                </label>

                <div className="space-y-1">
                  <label className="text-xs text-ink-muted font-semibold uppercase block">Detalle del Gasto (Pasajes / Movilidad)</label>
                  <textarea
                    rows={3}
                    placeholder="Ej. Pasajes en mototaxi / colectivo ruta Pichanaki - La Merced..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2.5 text-xs text-ink focus-visible:outline-none resize-none"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-ink-muted font-semibold uppercase block">Monto (S/)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))}
                    className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2 text-xs text-ink font-mono font-bold focus-visible:outline-none min-h-[40px]"
                    required
                  />
                </div>
              </>
            ) : (
              <>
            {/* RUC Issuer (Auto-busca Razón Social al completar 11 dígitos) */}
            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">RUC Emisor Comprobante</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={11}
                  placeholder="Ej. 20124567891"
                  value={rucIssuer}
                  onChange={(e) => {
                    const nextRuc = e.target.value.replace(/\D/g, "");
                    setRucIssuer(nextRuc);
                    setRucSunatState(null);
                    setCompanyName("");
                    setSunatValidationResult(null);
                    if (nextRuc.length === 11) {
                      handleLookupRucName(nextRuc);
                    }
                  }}
                  className="flex-1 min-w-0 bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2 text-xs text-ink font-mono focus-visible:outline-none min-h-[40px]"
                  required
                />
                <button
                  type="button"
                  onClick={() => handleLookupRucName(rucIssuer)}
                  disabled={isLookingUpRuc || rucIssuer.length < 11}
                  className="bg-surface-2 hover:bg-surface-3 text-ink border border-line font-semibold px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 min-h-[40px] shrink-0"
                  title="Buscar Razón Social del RUC"
                >
                  {isLookingUpRuc ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  <span>Buscar RUC</span>
                </button>
              </div>
            </div>

            {/* Razón Social */}
            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Razón Social Emisor</label>
              <input
                type="text"
                placeholder="Ej. Hotel Real Trujillo S.A.C."
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2 text-xs text-ink focus-visible:outline-none min-h-[40px]"
                required
              />
            </div>

            {/* Origen / Destino opcional para Transporte */}
            {category === "Transporte" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block">De (Origen - Opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej. Aeropuerto Callao"
                    value={originLocation}
                    onChange={(e) => setOriginLocation(e.target.value)}
                    className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block">A (Destino - Opcional)</label>
                  <input
                    type="text"
                    placeholder="Ej. Domicilio / Cliente"
                    value={destinationLocation}
                    onChange={(e) => setDestinationLocation(e.target.value)}
                    className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Serie & Número */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1 min-w-0">
                <label className="text-xs text-ink-muted font-semibold uppercase block">Serie</label>
                <input
                  type="text"
                  placeholder="F001"
                  value={series}
                  onChange={(e) => {
                    setSeries(e.target.value.toUpperCase());
                    setSunatValidationResult(null);
                  }}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink font-mono focus-visible:outline-none uppercase min-h-[40px]"
                  required
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs text-ink-muted font-semibold uppercase block">Número</label>
                <input
                  type="text"
                  placeholder="0004521"
                  value={number}
                  onChange={(e) => {
                    setNumber(e.target.value);
                    setSunatValidationResult(null);
                  }}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink font-mono focus-visible:outline-none min-h-[40px]"
                  required
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="text-xs text-ink-muted font-semibold uppercase block">Monto (S/)</label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value === "" ? "" : Number(e.target.value));
                    setSunatValidationResult(null);
                  }}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink font-mono font-bold focus-visible:outline-none min-h-[40px]"
                  required
                />
              </div>
            </div>

            {/* Botón Validar Comprobante SUNAT (solo habilitado cuando RUC, Serie, Número y Monto están completos) */}
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleValidateSunat}
                disabled={isValidatingSunat || !isReadyToValidateSunat}
                className="w-full bg-ink-muted hover:bg-ink text-ink-inverse font-semibold px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-h-[38px]"
                title={
                  isReadyToValidateSunat
                    ? "Validar comprobante completo en SUNAT y verificar no duplicidad"
                    : "Complete RUC (11 dígitos), Serie, Número y Monto para habilitar la validación"
                }
              >
                {isValidatingSunat ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>Validar Comprobante en SUNAT</span>
              </button>
              {!isReadyToValidateSunat && (
                <p className="text-[10px] text-ink-subtle text-center">
                  Complete RUC, Serie, Número y Monto para habilitar la validación del comprobante.
                </p>
              )}
            </div>

            {/* SUNAT Verification Banner */}
            {sunatValidationResult && (
              <div className={`p-3 rounded-xl border text-xs font-mono space-y-1 ${
                sunatValidationResult.valid
                  ? "bg-success-soft/30 text-success-fg dark:bg-success-soft border-success/30"
 : "bg-danger-soft/40 text-danger-fg dark:bg-danger-soft border-danger/30"
              }`}>
                <div className="flex items-center gap-1.5 font-bold">
                  {sunatValidationResult.valid ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
                  <span>{sunatValidationResult.sunatStatus}: {sunatValidationResult.message}</span>
                </div>
              </div>
            )}

            {/* Receipt Photo Upload (Cámara directa + Galería) */}
            <div className="space-y-1.5">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Foto o Imagen del Comprobante</label>
              <div className="flex items-center gap-2">
                <label className="flex-1 bg-brand/10 hover:bg-brand/15 border border-brand/30 rounded-xl px-3 py-2 text-center cursor-pointer transition-all flex items-center justify-center gap-1.5">
                  <Camera className="w-4 h-4 text-brand-fg shrink-0" />
                  <span className="text-xs text-brand-fg font-bold">
                    {receiptImage ? "Tomar otra foto" : "Tomar Foto"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>

                <label className="flex-1 bg-surface-2 dark:bg-surface-2/60 border border-dashed border-line-strong dark:border-line hover:border-brand rounded-xl px-3 py-2 text-center cursor-pointer transition-all flex items-center justify-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-ink-subtle shrink-0" />
                  <span className="text-xs text-ink-muted font-semibold">
                    {receiptImage ? "Cambiar archivo" : "Subir Imagen"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>

                {receiptImage && (
                  <div className="relative w-12 h-10 rounded-xl overflow-hidden border border-line shrink-0 group">
                    <img src={receiptImage} alt="Comprobante" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setViewingImage(receiptImage)}
                      className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-all cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Sustento / Observación</label>
              <textarea
                rows={2}
                placeholder="Ej. Almuerzo corporativo con cliente de la zona..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2 text-xs text-ink focus-visible:outline-none resize-none"
              />
            </div>
              </>
            )}

            {isRucBaja && (
              <div className="p-3 bg-danger-soft/50 border border-danger/40 text-danger-fg rounded-xl text-xs font-bold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Registro bloqueado: el RUC {rucIssuer} figura en estado <strong>{effectiveRucState}</strong> en SUNAT. No se permite registrar comprobantes de un emisor dado de baja.
                </span>
              </div>
            )}

            {selectedBudget && Number(amount) > 0 && Number(amount) > selectedBudget.balance && (
              <div className="p-3 bg-warning-soft/40 border border-warning/40 text-warning-fg rounded-xl text-xs font-medium flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Aviso: Este registro excede el saldo disponible de tu viático asignado en{" "}
                  <strong className="font-mono">S/ {(Number(amount) - selectedBudget.balance).toFixed(2)}</strong>.{" "}
                  Puedes registrar el sustento igualmente y quedará sujeto a revisión/reembolso.
                </span>
              </div>
            )}

            {formSuccess && (
              <div className="p-3 bg-success-soft border border-success/30 text-success-fg rounded-xl text-xs text-center font-bold">
                {formSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isRucBaja}
              className="btn-primary w-full gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Receipt className="w-4 h-4" />
              <span>Registrar y Sustentar Viático</span>
            </button>
          </form>
        </div>

        {/* Right Column: Mi Presupuesto Asignado + Historial */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5">
          {/* Mi Presupuesto de Viáticos Asignado */}
          {(myAssignedBudgets.length > 0 || !isFinanceOrAdmin) && (
            <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 space-y-3">
              {myAssignedBudgets.length > 0 ? (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-line">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Wallet className="w-4 h-4 text-brand-fg shrink-0" />
                      <h4 className="font-extrabold text-sm text-ink font-display truncate">
                        {myAssignedBudgets.length > 1 ? `Mis Viáticos Asignados (${myAssignedBudgets.length})` : "Mi Presupuesto de Viáticos Asignado"}
                      </h4>
                      {activeBudgetWithDeadline?.id && (
                        <span className="px-2 py-0.5 rounded-lg bg-brand/10 border border-brand/25 text-brand-fg text-[11px] font-mono font-extrabold shrink-0">
                          {activeBudgetWithDeadline.id}
                        </span>
                      )}
                      {activeBudgetWithDeadline?.notes && (
                        <span className="text-xs text-ink-subtle font-medium truncate">
                          • {activeBudgetWithDeadline.notes}
                        </span>
                      )}
                    </div>

                    {activeBudgetWithDeadline?.dueDate && daysRemaining !== null && (
                      <div
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                          daysRemaining < 0
                            ? "bg-danger-soft text-danger-fg border-danger/30"
                            : daysRemaining <= 2
                            ? "bg-warning-soft text-warning-fg border-warning/30"
                            : "bg-success-soft text-success-fg border-success/30"
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          Límite: {activeBudgetWithDeadline.dueDate} •{" "}
                          {daysRemaining < 0
                            ? `Vencido (${Math.abs(daysRemaining)}d)`
                            : daysRemaining === 0
                            ? "Vence hoy"
                            : `Quedan ${daysRemaining} día(s)`}
                        </span>
                      </div>
                    )}
                  </div>

                  {myAssignedBudgets.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                      {myAssignedBudgets.map((b, idx) => {
                        const isSelected = b.id === selectedBudget?.id;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setSelectedBudgetId(b.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-2 ${
                              isSelected
                                ? "bg-brand text-brand-contrast border-brand shadow-xs"
                                : "bg-surface-2/70 text-ink-muted hover:text-ink border-line"
                            }`}
                          >
                            <span>#{idx + 1} {b.id} {b.notes ? `· ${b.notes}` : ""}</span>
                            <span className={`font-mono text-[11px] px-1.5 py-0.2 rounded-md ${isSelected ? "bg-white/20 text-white" : "bg-surface text-brand-fg"}`}>
                              S/ {b.balance.toFixed(2)} / {b.assigned.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-surface-2/60 rounded-xl p-3 border border-line/50">
                      <span className="text-[10px] font-bold text-ink-subtle uppercase block">MONTO ASIGNADO</span>
                      <span className="text-base font-extrabold font-mono text-ink mt-0.5 block">
                        S/ {myTotalAssigned.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-surface-2/60 rounded-xl p-3 border border-line/50">
                      <span className="text-[10px] font-bold text-ink-subtle uppercase block">SUSTENTADO / CONSUMIDO</span>
                      <span className="text-base font-extrabold font-mono text-warning-fg mt-0.5 block">
                        S/ {myTotalSpent.toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-surface-2/60 rounded-xl p-3 border border-line/50">
                      <span className="text-[10px] font-bold text-ink-subtle uppercase block">SALDO POR RENDIR</span>
                      <span
                        className={`text-base font-extrabold font-mono mt-0.5 block ${
                          myBalance <= 0 ? "text-danger-fg" : "text-brand-fg"
                        }`}
                      >
                        S/ {myBalance.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] font-bold text-ink-subtle">
                      <span>Avance de Rendición</span>
                      <span className="font-mono">
                        {myTotalAssigned > 0 ? Math.min(100, Math.round((myTotalSpent / myTotalAssigned) * 100)) : 0}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-surface-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 rounded-full ${
                          myBalance <= 0 ? "bg-danger" : "bg-brand"
                        }`}
                        style={{
                          width: `${myTotalAssigned > 0 ? Math.min(100, Math.round((myTotalSpent / myTotalAssigned) * 100)) : 0}%`
                        }}
                      />
                    </div>
                  </div>
                  {myBalance < 0 && (
                    <div className="p-2.5 bg-warning-soft/35 border border-warning/30 text-warning-fg rounded-xl text-xs font-medium flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>
                        Has excedido el monto total asignado en{" "}
                        <strong className="font-mono">S/ {Math.abs(myBalance).toFixed(2)}</strong>{" "}
                        (Asignado: S/ {myTotalAssigned.toFixed(2)}).
                      </span>
                    </div>
                  )}
                </>
              ) : myLiquidatedBudgets.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-ink-subtle shrink-0" />
                      <h4 className="font-extrabold text-sm text-ink font-display">
                        Último Viático Asignado (Cerrado / Liquidado)
                      </h4>
                      <span className="px-2 py-0.5 rounded-lg bg-brand/10 border border-brand/25 text-brand-fg text-[11px] font-mono font-extrabold">
                        {myLiquidatedBudgets[0].id}
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-surface-2 border border-line text-ink-muted">
                      Estado: Liquidado
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-surface-2/60 rounded-xl p-3 border border-line/50">
                      <span className="text-[10px] font-bold text-ink-subtle uppercase block">MONTO ASIGNADO</span>
                      <span className="text-base font-extrabold font-mono text-ink mt-0.5 block">
                        S/ {Number(myLiquidatedBudgets[0].assigned || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-surface-2/60 rounded-xl p-3 border border-line/50">
                      <span className="text-[10px] font-bold text-ink-subtle uppercase block">SUSTENTADO / CONSUMIDO</span>
                      <span className="text-base font-extrabold font-mono text-warning-fg mt-0.5 block">
                        S/ {Number(myLiquidatedBudgets[0].spent || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="bg-surface-2/60 rounded-xl p-3 border border-line/50">
                      <span className="text-[10px] font-bold text-ink-subtle uppercase block">SALDO FINAL</span>
                      <span className="text-base font-extrabold font-mono text-ink-muted mt-0.5 block">
                        S/ {(Number(myLiquidatedBudgets[0].assigned || 0) - Number(myLiquidatedBudgets[0].spent || 0)).toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Este viático ya fue liquidado y cerrado. No tienes asignaciones activas pendientes de rendición en este momento.
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-3 text-xs text-ink-muted">
                  <Wallet className="w-4 h-4 text-ink-subtle shrink-0" />
                  <span>
                    Aún no tienes un monto de viático asignado por Administración. Los comprobantes que registres aquí quedarán pendientes de aprobación para reembolso.
                  </span>
                </div>
              )}
            </div>
          )}
          <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 shadow-xs space-y-4">
            {/* List Header & Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
              <h4 className="font-extrabold text-sm text-ink font-display flex items-center gap-2">
                <FileText className="w-4 h-4 text-brand-fg" />
                Historial Comprobantes Sustentados ({filteredExpenses.length})
              </h4>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                {/* Search */}
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
                  <input
                    type="text"
                    placeholder="Buscar RUC, emisor, zona, distrito..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full sm:w-52 bg-surface-2 border-none rounded-xl pl-8 pr-3 py-2 sm:py-1.5 text-xs focus-visible:outline-none"
                  />
                </div>

                {/* Status Filter */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto bg-surface-2 border-none rounded-xl px-2.5 py-2 sm:py-1.5 text-xs font-semibold focus-visible:outline-none cursor-pointer"
                >
                  <option value="all">Todos los Estados</option>
                  <option value="Pendiente">Pendiente</option>
                  <option value="Aprobado">Aprobado</option>
                  <option value="Observado">Observado</option>
                  <option value="Rechazado">Rechazado</option>
                </select>
              </div>
            </div>

            {/* Expense Cards */}
            {filteredExpenses.length === 0 ? (
              <div className="py-12 text-center text-ink-subtle text-xs font-medium">
                No hay comprobantes de viáticos registrados que coincidan con los filtros.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="p-4 bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-brand/border transition-all text-left"
                  >
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold font-mono text-brand-fg">{exp.id}</span>
                        <span className="text-xs bg-line/60 dark:bg-surface-2 text-ink dark:text-ink-muted font-semibold px-2 py-0.5 rounded-md">
                          {exp.category}
                        </span>
                        <span className="text-xs font-mono text-ink-subtle">Emisión: {exp.date}</span>
                        {exp.registeredAt && (
                          <span className="text-xs font-mono text-ink-subtle bg-surface-2 px-2 py-0.5 rounded-md">
                            Registro: {exp.registeredAt}
                          </span>
                        )}

                        {/* SUNAT Badge */}
                        <span className={`text-micro font-mono font-bold px-2 py-0.5 rounded-full border ${
                          exp.sunatStatus === "ACEPTADO"
                            ? "bg-success-soft/30 text-success-fg dark:bg-success/60 border-success/30"
 : "bg-danger-soft/40 text-danger-fg dark:bg-danger-soft border-danger/30"
                        }`}>
                          SUNAT: {exp.sunatStatus}
                        </span>
                      </div>

                      <h5 className="text-xs font-bold text-ink truncate">{exp.companyName}</h5>
                      
                      <div className="text-xs text-ink-muted font-mono flex flex-wrap gap-2">
                        <span>RUC: {exp.rucIssuer}</span>
                        <span>•</span>
                        <span>{exp.docType}: {exp.series}-{exp.number}</span>
                        <span>•</span>
                        <span>Asesor: <strong className="text-ink dark:text-ink-muted">{exp.advisor}</strong></span>
                      </div>

                      {formatExpenseLocation(exp) && (
                        <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                          <MapPin className="w-3.5 h-3.5 text-brand-fg shrink-0" />
                          <span className="truncate font-medium">{formatExpenseLocation(exp)}</span>
                        </div>
                      )}

                      {exp.notes && (
                        <p className="text-xs text-ink-subtle italic">"{exp.notes}"</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-4 border-t md:border-t-0 pt-2 md:pt-0 border-line shrink-0">
                      <div className="text-right">
                        <span className="text-micro text-ink-subtle block font-medium uppercase">MONTO</span>
                        <span className="text-sm font-extrabold font-mono text-ink">
                          S/ {exp.amount.toFixed(2)}
                        </span>
                      </div>

                      {/* Photo Button */}
                      {exp.receiptImage && (
                        <button type="button"
                          onClick={() => setViewingImage(exp.receiptImage!)}
                          className="p-2 bg-surface-2 hover:bg-field-hover text-ink-muted rounded-xl text-xs transition-all cursor-pointer flex items-center gap-1 font-semibold"
                          title="Ver Foto del Comprobante"
                        >
                          <Eye className="w-3.5 h-3.5 text-brand-fg" />
                          <span>Foto</span>
                        </button>
                      )}

                      {/* Approval Status Badge & Actions */}
                      <div className="flex flex-col items-end gap-1">
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          exp.approvalStatus === "Aprobado"
                            ? "bg-success-soft/30 text-success-fg dark:bg-success/60 border border-success/30"
                            : exp.approvalStatus === "Observado" || exp.approvalStatus === "Rechazado"
                            ? "bg-danger-soft/40 text-danger-fg dark:bg-danger-soft border border-danger/30"
                            : "bg-warning-soft/40 text-warning-fg dark:bg-warning/60 border border-warning/30"
                        }`}>
                          {exp.approvalStatus}
                        </span>

                        {isFinanceOrAdmin && exp.approvalStatus === "Pendiente" && (
                          <div className="flex gap-1 pt-1">
                            <button type="button"
                              onClick={() => onUpdateExpenseStatus(exp.id, "Aprobado")}
                              className="px-2 py-0.5 bg-success hover:bg-success text-white rounded-lg text-xs font-bold cursor-pointer transition-all"
                            >
                              Aprobar
                            </button>
                            <button type="button"
                              onClick={() => onUpdateExpenseStatus(exp.id, "Observado")}
                              className="px-2 py-0.5 bg-danger hover:bg-danger text-white rounded-lg text-xs font-bold cursor-pointer transition-all"
                            >
                              Observar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FULLSCREEN RECEIPT IMAGE MODAL */}
      {viewingImage && (
        <div className="fixed inset-0 z-50 bg-ink/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-line">
              <h4 className="font-extrabold text-sm text-ink flex items-center gap-2 font-display">
                <ImageIcon className="w-4 h-4 text-brand-fg" />
                Foto Adjunta del Comprobante
              </h4>
              <button type="button"
                onClick={() => setViewingImage(null)}
                className="p-1.5 text-ink-subtle hover:text-ink bg-surface-2 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-hidden rounded-2xl border border-line flex items-center justify-center bg-black">
              <img src={viewingImage} alt="Comprobante de Pago" className="max-h-[65vh] w-auto object-contain" />
            </div>

            <div className="flex justify-end">
              <button type="button"
                onClick={() => setViewingImage(null)}
                className="bg-surface-2 hover:bg-field-hover text-ink dark:text-ink-muted font-bold py-2 px-5 rounded-xl text-xs cursor-pointer"
              >
                Cerrar Visor
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
