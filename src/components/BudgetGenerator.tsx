import React, { useState, useRef, useEffect, useMemo } from "react";
import { 
  Trash2, Search, FileText, Check, ArrowRight, User, Hash, 
  AlertTriangle, ShieldCheck, Zap, Plus, ShoppingCart, 
  CreditCard, Calendar, DollarSign, Store, Sparkles, X, ChevronRight,
  Phone, Download, Copy, CheckCheck, MessageCircle, ExternalLink,
  Percent, Tag, Truck, MapPin
} from "lucide-react";
import { calcularPrecioLinea, ContextoCalculo } from "../utils/discountEngine";
import { QuoteItem, Quote, Product, TransportAgency } from "../types";
import { useAppStore } from "../store/useAppStore";
import { 
  generateQuotePDF, 
  shareQuoteViaWhatsApp, 
  buildQuoteWhatsAppMessage,
  normalizePeruvianPhone 
} from "../utils/quotePdfGenerator";

interface BudgetGeneratorProps {
  budgetItems: QuoteItem[];
  onUpdateQty: (sku: string, newQty: number) => void;
  onRemoveItem: (sku: string) => void;
  onClearBudget: () => void;
  onSaveQuote: (quote: Omit<Quote, "id" | "date"> & { paymentType?: "Contado" | "Crédito"; validityDays?: number; quoteSeries?: string }) => Promise<Quote | null>;
  currentUserName: string;
  region?: "LIMA" | "PROVINCIA";
  advisorRole?: string;
  errorMsg?: string | null;
  onClearError?: () => void;
}

export function BudgetGenerator({
  budgetItems,
  onUpdateQty,
  onRemoveItem,
  onClearBudget,
  onSaveQuote,
  currentUserName,
  region,
  advisorRole,
  errorMsg,
  onClearError
}: BudgetGeneratorProps) {
  const { products, setBudgetItems, companySettings, discountRules, currentUser } = useAppStore();

  const sellerSeries = currentUser?.quoteSeries || "AUTO";
  const todayDisplay = new Date().toLocaleDateString("es-PE");

  // Search & Omnibox states
  const [searchQuery, setSearchQuery] = useState("");
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Client & Document states
  const [ruc, setRuc] = useState("");
  const [clientName, setClientName] = useState("");
  const [address, setAddress] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [isSearchingSUNAT, setIsSearchingSUNAT] = useState(false);
  const [sunatStatus, setSunatStatus] = useState<"idle" | "success" | "error">("idle");
  const [apiSource, setApiSource] = useState<string | null>(null);

  // Commercial conditions
  const [paymentType, setPaymentType] = useState<"Contado" | "Crédito">("Contado");
  const [creditDays, setCreditDays] = useState<number>(15);
  const [validityDays] = useState<number>(5);
  const [currency, setCurrency] = useState<"PEN" | "USD">("PEN");
  const [notes, setNotes] = useState("");

  // Transport Agency states
  const [transportAgencies, setTransportAgencies] = useState<TransportAgency[]>([]);
  const [selectedAgencyId, setSelectedAgencyId] = useState<string>("");
  const [agencyRuc, setAgencyRuc] = useState<string>("");
  const [agencyName, setAgencyName] = useState<string>("");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [agencyBranchName, setAgencyBranchName] = useState<string>("");
  const [agencyAddress, setAgencyAddress] = useState<string>("");
  const [isSearchingAgency, setIsSearchingAgency] = useState<boolean>(false);

  useEffect(() => {
    fetch("/api/transport-agencies")
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setTransportAgencies(data);
      })
      .catch(() => {});
  }, []);

  // Save & Share states
  const [isSaving, setIsSaving] = useState(false);
  const [savedQuoteForShare, setSavedQuoteForShare] = useState<Quote | null>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<{ message: string; type: "success" | "info" } | null>(null);
  const [isSharingWhatsApp, setIsSharingWhatsApp] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  // Keyboard shortcut listener: F2 or Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Filtered products for quick-add dropdown
  const filteredProducts = searchQuery.trim().length >= 1
    ? products.filter((p) => {
        const query = searchQuery.toLowerCase().trim();
        return (
          p.sku.toLowerCase().includes(query) ||
          p.name.toLowerCase().includes(query) ||
          (p.tags && p.tags.some(t => t.toLowerCase().includes(query)))
        );
      }).slice(0, 7)
    : [];

  // Popular / High rotation quick chips
  const popularProducts = products.slice(0, 4);

  // Add product to quote
  const handleAddProduct = (product: Product, qtyToAdd = 1) => {
    const existing = budgetItems.find((i) => i.sku === product.sku);
    if (existing) {
      onUpdateQty(product.sku, existing.qty + qtyToAdd);
    } else {
      setBudgetItems([
        ...budgetItems,
        {
          sku: product.sku,
          name: product.name,
          price: product.basePrice,
          qty: qtyToAdd
        }
      ]);
    }
    setSearchQuery("");
    setIsSearchFocused(false);
  };

  // Real-time calculation of discounts and prices per line based on commercial rules (independiente por producto)
  const lineCalculations = useMemo(() => {
    return budgetItems.map((item) => {
      const matchingProd = products.find((p) => p.sku === item.sku);
      const basePrice = Number(matchingProd?.basePrice ?? item.basePrice ?? item.price ?? 0);
      const qtyItem = Number(item.qty) || 1;
      const ctx: ContextoCalculo = {
        sku: item.sku,
        productName: item.name || matchingProd?.name || null,
        categoriaId: matchingProd?.categoriaId || null,
        basePrice,
        qty: qtyItem,
        metodoPago: paymentType === "Crédito" ? "CREDITO" : "CONTADO",
        region: region || null,
        role: advisorRole || null,
        familiaId: matchingProd?.familia?.id || null,
        subFamiliaId: matchingProd?.subFamilia?.id || null,
        lineaId: matchingProd?.linea?.id || null,
        montoTotalPedido: basePrice * qtyItem,
      };

      const resultado = calcularPrecioLinea((discountRules || []) as any, ctx);
      const hasDiscount = resultado.descuentoUnitario > 0;
      const savingsLine = resultado.descuentoUnitario * item.qty;

      return {
        ...item,
        matchingProd,
        basePrice,
        priceFinal: resultado.precioUnitario,
        discountUnit: resultado.descuentoUnitario,
        discountTotal: savingsLine,
        discountPercent: resultado.descuentoPorcentaje,
        lineTotal: resultado.totalLinea,
        ruleApplied: resultado.reglaAplicada,
        subsidyRule: resultado.reglaSubsidio,
        hasDiscount,
        message: resultado.mensaje,
      };
    });
  }, [budgetItems, products, discountRules, paymentType, region, advisorRole]);

  // Computations based on company settings and authorized discounted prices
  const igvPercent = Number(companySettings?.igvPercent || 18);
  const igvRate = igvPercent / 100;
  const grossTotal = lineCalculations.reduce((acc, curr) => acc + (curr.basePrice * curr.qty), 0);
  const totalSavings = lineCalculations.reduce((acc, curr) => acc + curr.discountTotal, 0);
  const total = Number(lineCalculations.reduce((acc, curr) => acc + curr.lineTotal, 0).toFixed(2));
  const subtotal = Number((total / (1 + igvRate)).toFixed(2));
  const igv = Number((total - subtotal).toFixed(2));
  const totalUnits = budgetItems.reduce((acc, curr) => acc + curr.qty, 0);
  const globalDiscountPercent = grossTotal > 0 ? (totalSavings / grossTotal) * 100 : 0;

  // Document type helper
  const cleanDoc = ruc.trim().replace(/\D/g, "");
  const detectedDocType = cleanDoc.length === 8 ? "DNI" : cleanDoc.length === 11 ? "RUC" : cleanDoc.length > 0 ? "DOC" : null;

  // Connects with real server-side SUNAT / Peru API query
  const querySUNAT = async () => {
    if (!cleanDoc) return;
    setIsSearchingSUNAT(true);
    setSunatStatus("idle");
    setApiSource(null);
    try {
      const res = await fetch(`/api/sunat/${cleanDoc}`);
      if (!res.ok) throw new Error("Error querying SUNAT");
      const data = await res.json();
      if (data.businessName) {
        setClientName(data.businessName);
        setAddress(data.address || "Dirección Fiscal Registrada en SUNAT");
        if (data.phone) setClientPhone(data.phone);
        setSunatStatus("success");
        setApiSource(data.source === "PeruAPI" ? "Peru API" : "SUNAT / RENIEC");
      } else {
        setSunatStatus("error");
      }
    } catch (err) {
      setSunatStatus("error");
    } finally {
      setIsSearchingSUNAT(false);
    }
  };

  const applyAgencySelection = (agency: TransportAgency) => {
    setSelectedAgencyId(agency.id);
    setAgencyRuc(agency.ruc);
    setAgencyName(agency.businessName);
    const defaultBranch =
      agency.branches.find((b) => b.isDefault) || agency.branches[0] || null;
    if (defaultBranch) {
      setSelectedBranchId(defaultBranch.id);
      setAgencyBranchName(defaultBranch.branchName);
      setAgencyAddress(defaultBranch.address);
    } else {
      setSelectedBranchId("");
      setAgencyBranchName("");
      setAgencyAddress("");
    }
  };

  const handleSelectAgency = (agencyId: string) => {
    if (!agencyId) {
      setSelectedAgencyId("");
      setAgencyRuc("");
      setAgencyName("");
      setSelectedBranchId("");
      setAgencyBranchName("");
      setAgencyAddress("");
      return;
    }
    const found = transportAgencies.find((a) => a.id === agencyId);
    if (found) applyAgencySelection(found);
  };

  const handleAgencyRucLookup = async (rucInput?: string) => {
    const clean = (rucInput ?? agencyRuc).replace(/\D/g, "");
    if (clean.length !== 11) return;

    const localMatch = transportAgencies.find((a) => a.ruc === clean);
    if (localMatch) {
      applyAgencySelection(localMatch);
      return;
    }

    setIsSearchingAgency(true);
    try {
      const res = await fetch(`/api/sunat/${clean}`);
      if (res.ok) {
        const data = await res.json();
        const name = data?.businessName || data?.name || "";
        if (name) {
          setSelectedAgencyId("");
          setAgencyName(name);
          setSelectedBranchId("");
          setAgencyBranchName("Dirección Fiscal SUNAT");
          setAgencyAddress(data.address || "");
        }
      }
    } catch {
      // ignore lookup error
    } finally {
      setIsSearchingAgency(false);
    }
  };

  const handleSave = async (status: "Pendiente" | "Aceptada") => {
    if (budgetItems.length === 0) return;
    if (!clientName.trim()) {
      alert("Por favor ingrese la Razón Social o Nombre del cliente.");
      return;
    }
    if (!address.trim()) {
      alert("La Dirección de Despacho es obligatoria.");
      return;
    }
    if (!clientPhone.trim()) {
      alert("El Teléfono / WhatsApp del cliente es obligatorio.");
      return;
    }

    setIsSaving(true);
    onClearError?.();
    try {
      const quotePayload = {
        clientName: clientName.trim(),
        clientDoc: ruc.trim() || "S/D",
        clientAddress: address.trim(),
        clientPhone: clientPhone.trim(),
        advisor: currentUserName,
        total,
        subtotal,
        igv,
        status,
        items: lineCalculations.map((l) => ({
          sku: l.sku,
          name: l.name,
          qty: l.qty,
          price: l.priceFinal,
          basePrice: l.basePrice,
          discountUnit: l.discountUnit,
          discountTotal: l.discountTotal,
          discountPercent: l.discountPercent,
          discountMessage: l.message
        })),
        paymentType,
        creditDays: paymentType === "Crédito" ? creditDays : null,
        validityDays: 5,
        transportAgencyId: selectedAgencyId || null,
        transportAgencyRuc: agencyRuc.trim() || null,
        transportAgencyName: agencyName.trim() || null,
        transportAgencyBranch: agencyBranchName.trim() || null,
        transportAgencyAddress: agencyAddress.trim() || null,
        quoteSeries: currentUser?.quoteSeries
      };

      const savedQuote = await onSaveQuote(quotePayload);
      if (!savedQuote) return;

      const completeQuote: Quote = {
        ...savedQuote,
        clientPhone: clientPhone.trim(),
        clientAddress: address.trim(),
        paymentType,
        creditDays: paymentType === "Crédito" ? creditDays : null,
        validityDays: 5,
        transportAgencyId: selectedAgencyId || null,
        transportAgencyRuc: agencyRuc.trim() || null,
        transportAgencyName: agencyName.trim() || null,
        transportAgencyBranch: agencyBranchName.trim() || null,
        transportAgencyAddress: agencyAddress.trim() || null,
      };

      setSavedQuoteForShare(completeQuote);
      setIsShareModalOpen(true);
      setShareFeedback(null);
    } catch (err) {
      console.error("Error saving quote", err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (!savedQuoteForShare) return;
    setIsSharingWhatsApp(true);
    setShareFeedback(null);
    try {
      const res = await shareQuoteViaWhatsApp(savedQuoteForShare, clientPhone);
      if (res.method === "whatsapp-web") {
        setShareFeedback({
          type: "info",
          message: "Se generó el PDF y se abrió WhatsApp Web con el mensaje oficial. ¡Solo arrastre o adjunte el PDF descargado!"
        });
      } else if (res.method === "native-share") {
        setShareFeedback({
          type: "success",
          message: "¡Cotización compartida con archivo PDF adjunto a WhatsApp!"
        });
      }
    } catch (err) {
      console.error("Error sharing quote:", err);
    } finally {
      setIsSharingWhatsApp(false);
    }
  };

  const handleDownloadPDF = () => {
    if (!savedQuoteForShare) return;
    generateQuotePDF(savedQuoteForShare, { autoDownload: true });
    setShareFeedback({
      type: "success",
      message: `El archivo Cotizacion_${savedQuoteForShare.id}.pdf se descargó exitosamente.`
    });
  };

  const handleCopyMessage = () => {
    if (!savedQuoteForShare) return;
    const msg = buildQuoteWhatsAppMessage(savedQuoteForShare);
    navigator.clipboard.writeText(msg);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  const handleCloseAndNewQuote = () => {
    setIsShareModalOpen(false);
    setSavedQuoteForShare(null);
    setShareFeedback(null);
    onClearBudget();
    setRuc("");
    setClientName("");
    setAddress("");
    setClientPhone("");
    setSunatStatus("idle");
    setApiSource(null);
  };

  return (
    <div className="space-y-4 text-left">
      {/* 1. CABECERA DEL DOCUMENTO ERP (Datos del Cliente + Datos Comerciales) */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-brand/10 text-brand-fg">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-ink font-display">
                Cotización Comercial ERP
              </h3>
              <p className="text-[11px] text-ink-subtle font-mono">
                Serie asignada: <strong className="text-brand-fg">{sellerSeries}</strong> · Correlativo generado automáticamente al guardar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-surface-2 border border-line text-[11px] font-mono font-bold text-ink-muted">
              BORRADOR · {sellerSeries}-XXXXXX
            </span>
            {detectedDocType && (
              <span className="px-2 py-1 rounded-lg bg-brand/10 text-brand-fg text-[10px] font-bold font-mono uppercase">
                {detectedDocType} ({cleanDoc.length} dígitos)
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Izquierda (7 cols): Datos del Cliente */}
          <div className="lg:col-span-7 space-y-3">
            <div className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-brand-fg" />
              <span>Datos del Cliente</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5 space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">RUC / DNI</label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-subtle" />
                    <input
                      type="text"
                      placeholder="Ej. 20608542193"
                      value={ruc}
                      onChange={(e) => setRuc(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          querySUNAT();
                        }
                      }}
                      className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl pl-8 pr-2.5 py-2 text-xs text-ink focus-visible:outline-none font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={querySUNAT}
                    disabled={isSearchingSUNAT || !cleanDoc}
                    className="btn-danger-ghost px-2.5 h-[34px] shrink-0 text-[11px] font-bold"
                    title="Consultar en SUNAT / RENIEC"
                  >
                    {isSearchingSUNAT ? "..." : "SUNAT"}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-7 space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Razón Social / Nombre *</label>
                <input
                  type="text"
                  placeholder="Nombre o razón comercial"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7 space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Dirección de Despacho *</label>
                <input
                  type="text"
                  required
                  placeholder="Av. Principal, Ciudad"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3 py-2 text-xs text-ink focus-visible:outline-none"
                />
              </div>

              <div className="sm:col-span-5 space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Teléfono / WhatsApp *</label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-subtle" />
                  <input
                    type="text"
                    required
                    placeholder="Ej. 987654321"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl pl-8 pr-3 py-2 text-xs text-ink focus-visible:outline-none font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Agencia de Transporte */}
            <div className="pt-2 border-t border-line/60 space-y-2">
              <div className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-brand-fg" />
                <span>Agencia de Transporte</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-5 space-y-1">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block">Seleccionar Agencia</label>
                  <select
                    value={selectedAgencyId}
                    onChange={(e) => handleSelectAgency(e.target.value)}
                    className="w-full bg-surface-2 text-xs font-semibold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                  >
                    <option value="">-- Ninguna / Digitar RUC --</option>
                    {transportAgencies.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.businessName} ({ag.ruc})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block">RUC Agencia</label>
                  <div className="flex gap-1">
                    <input
                      type="text"
                      maxLength={11}
                      placeholder="11 dígitos"
                      value={agencyRuc}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "");
                        setAgencyRuc(val);
                        if (val.length === 11) {
                          handleAgencyRucLookup(val);
                        } else if (!val) {
                          setSelectedAgencyId("");
                          setAgencyName("");
                          setSelectedBranchId("");
                          setAgencyBranchName("");
                          setAgencyAddress("");
                        }
                      }}
                      className="w-full bg-surface-2 rounded-xl px-2.5 py-2 text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
                    />
                    <button
                      type="button"
                      onClick={() => handleAgencyRucLookup()}
                      disabled={isSearchingAgency || agencyRuc.length !== 11}
                      title="Buscar RUC de Agencia"
                      className="px-2 py-2 rounded-xl bg-brand/10 text-brand-fg hover:bg-brand/20 text-[11px] font-bold disabled:opacity-40 cursor-pointer"
                    >
                      {isSearchingAgency ? "..." : <Search className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block">Razón Social Agencia</label>
                  <input
                    type="text"
                    placeholder="Razón social transportista"
                    value={agencyName}
                    onChange={(e) => setAgencyName(e.target.value)}
                    className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs font-medium text-ink focus:outline-none"
                  />
                </div>
              </div>

              {(selectedAgencyId || agencyAddress) && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  {selectedAgencyId && (() => {
                    const ag = transportAgencies.find((a) => a.id === selectedAgencyId);
                    if (!ag || ag.branches.length === 0) return null;
                    return (
                      <div className="sm:col-span-5 space-y-1">
                        <label className="text-[11px] text-ink-muted font-semibold uppercase block">Sucursal Agencia</label>
                        <select
                          value={selectedBranchId}
                          onChange={(e) => {
                            const br = ag.branches.find((b) => b.id === e.target.value);
                            if (br) {
                              setSelectedBranchId(br.id);
                              setAgencyBranchName(br.branchName);
                              setAgencyAddress(br.address);
                            }
                          }}
                          className="w-full bg-surface-2 text-xs font-semibold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                        >
                          {ag.branches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.branchName} {b.isDefault ? "(Predeterminada)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })()}
                  <div className={`${selectedAgencyId ? "sm:col-span-7" : "sm:col-span-12"} space-y-1`}>
                    <label className="text-[11px] text-ink-muted font-semibold uppercase flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-brand-fg" />
                      <span>Dirección Sucursal Agencia</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Dirección de entrega en agencia"
                      value={agencyAddress}
                      onChange={(e) => setAgencyAddress(e.target.value)}
                      className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs text-ink focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {sunatStatus === "success" && (
              <div className="p-2.5 bg-success-soft border border-success/30 text-success-fg rounded-xl flex items-center gap-2 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Validado con SUNAT · ACTIVO y HABIDO {apiSource ? `(${apiSource})` : ""}
                </span>
              </div>
            )}

            {sunatStatus === "error" && (
              <div className="p-2.5 bg-warning-soft dark:bg-warning/30 border border-warning/30 text-warning-fg rounded-xl flex items-center gap-2 text-xs font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>No se encontró RUC. Ingrese los datos de forma manual.</span>
              </div>
            )}
          </div>

          {/* Derecha (5 cols): Datos Comerciales del Documento */}
          <div className="lg:col-span-5 lg:border-l lg:border-line lg:pl-5 space-y-3">
            <div className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-brand-fg" />
              <span>Condiciones del Documento</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Fecha Emisión</label>
                <div className="bg-surface-2 rounded-xl px-3 py-2 text-xs font-mono font-bold text-ink">
                  {todayDisplay}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Moneda</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as any)}
                  className="w-full bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                >
                  <option value="PEN">Soles (PEN)</option>
                  <option value="USD">Dólares (USD)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Forma de Pago</label>
                <select
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value as any)}
                  className="w-full bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                >
                  <option value="Contado">Contado Inmediato</option>
                  <option value="Crédito">Crédito Comercial</option>
                </select>
              </div>

              {paymentType === "Crédito" && (
                <div className="space-y-1">
                  <label className="text-[11px] text-ink-muted font-semibold uppercase block">Días de Crédito</label>
                  <select
                    value={creditDays}
                    onChange={(e) => setCreditDays(Number(e.target.value))}
                    className="w-full bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                  >
                    <option value={7}>7 Días</option>
                    <option value={15}>15 Días</option>
                    <option value={30}>30 Días</option>
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Validez Oferta</label>
                <select
                  value={validityDays}
                  disabled
                  className="w-full bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none opacity-90"
                >
                  <option value={5}>5 Días Calendario</option>
                </select>
              </div>

              <div className="col-span-2 space-y-1">
                <label className="text-[11px] text-ink-muted font-semibold uppercase block">Asesor / Sede</label>
                <div className="bg-surface-2 rounded-xl px-3 py-2 text-xs font-semibold text-ink truncate">
                  {currentUserName} · {currentUser?.branch || "Sede Lima"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. BUSCADOR Y DETALLE TABULAR DE LÍNEAS */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
        {/* Buscador de Productos + Chips Alta Rotación */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-fg" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Buscar por SKU, Nombre o Modelo (ej. 428H, Corona, Piñón, Pulsar)..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchFocused(true);
                }}
                onFocus={() => setIsSearchFocused(true)}
                onClick={() => setIsSearchFocused(true)}
                onBlur={() => setIsSearchFocused(false)}
                className="w-full bg-surface-2 hover:bg-surface-3 focus:bg-surface border border-line focus:border-brand rounded-xl pl-10 pr-24 py-2.5 text-xs text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20 transition-all font-medium"
              />
              <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="p-1 text-ink-subtle hover:text-ink cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-surface border border-line text-[10px] font-mono font-bold text-ink-subtle">
                  F2 / Ctrl+K
                </span>
              </div>
            </div>

            {isSearchFocused && searchQuery.trim().length >= 1 && (
              <div
                className="absolute left-0 right-0 top-full mt-2 bg-surface border border-line rounded-2xl shadow-xl z-50 overflow-hidden max-h-80 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150"
                onMouseDown={(e) => e.preventDefault()}
              >
                <div className="p-2 border-b border-line bg-surface-2/60 flex items-center justify-between text-micro text-ink-subtle font-bold uppercase tracking-wider">
                  <span>Resultados en Catálogo ({filteredProducts.length})</span>
                  <span>Clic o Enter para agregar</span>
                </div>
                {filteredProducts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-ink-muted">
                    No se encontraron productos con el término <span className="font-bold text-ink">"{searchQuery}"</span>
                  </div>
                ) : (
                  <div className="divide-y divide-line/60">
                    {filteredProducts.map((prod) => {
                      const inCart = budgetItems.find((i) => i.sku === prod.sku);
                      const isLowStock = prod.stock > 0 && prod.stock <= 5;
                      const isOutOfStock = prod.stock <= 0;

                      return (
                        <div
                          key={prod.sku}
                          onClick={() => handleAddProduct(prod)}
                          className="p-3 hover:bg-surface-2 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {prod.img ? (
                              <img src={prod.img} alt={prod.name} className="w-9 h-9 object-cover rounded-lg border border-line shrink-0" />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-brand/10 border border-brand/20 flex items-center justify-center text-brand-fg shrink-0">
                                <Zap className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-brand-fg">{prod.sku}</span>
                                <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                                  isOutOfStock
                                    ? "bg-danger-soft text-danger-fg"
                                    : isLowStock
                                    ? "bg-warning-soft text-warning-fg"
                                    : "bg-success-soft text-success-fg"
                                }`}>
                                  {isOutOfStock ? "Agotado" : `${prod.stock} disponibles`}
                                </span>
                              </div>
                              <h5 className="text-xs font-semibold text-ink truncate group-hover:text-brand-fg transition-colors">
                                {prod.name}
                              </h5>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono font-bold text-xs text-ink">
                              S/ {prod.basePrice.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddProduct(prod);
                              }}
                              className="btn-primary py-1 px-2.5 text-micro gap-1 rounded-lg"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{inCart ? `(${inCart.qty}) Añadir` : "Añadir"}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 shrink-0">
            <span className="text-[11px] font-bold text-ink-subtle uppercase flex items-center gap-1 shrink-0 mr-1">
              <Zap className="w-3 h-3 text-brand-fg" /> Alta Rotación:
            </span>
            {popularProducts.map((p) => (
              <button
                key={p.sku}
                type="button"
                onClick={() => handleAddProduct(p)}
                className="px-2.5 py-1.5 rounded-xl border border-line bg-surface hover:bg-surface-2 text-ink text-micro font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shadow-2xs hover:border-brand/40"
                title={`${p.name} - S/ ${p.basePrice.toFixed(2)}`}
              >
                <Plus className="w-3 h-3 text-brand-fg" />
                <span className="font-mono">{p.sku}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Cabecera de Tabla */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-brand-fg" />
            <h4 className="font-extrabold text-xs sm:text-sm text-ink font-display">
              Detalle de Productos ({budgetItems.length} ítems · {totalUnits} und.)
            </h4>
          </div>
          <div className="flex items-center gap-2">
            {totalSavings > 0 && (
              <span className="text-[11px] font-bold text-success-fg bg-success-soft px-2.5 py-0.5 rounded-full border border-success/20">
                Descuento aplicado: -S/ {totalSavings.toFixed(2)}
              </span>
            )}
            {budgetItems.length > 0 && (
              <button
                type="button"
                onClick={onClearBudget}
                className="text-xs font-semibold text-ink-subtle hover:text-danger-fg transition-colors cursor-pointer px-2 py-1 rounded-lg hover:bg-danger-soft"
              >
                Vaciar líneas
              </button>
            )}
          </div>
        </div>

        {budgetItems.length === 0 ? (
          <div className="py-12 px-4 text-center border-2 border-dashed border-line rounded-2xl bg-surface-2/40">
            <div className="w-11 h-11 rounded-2xl bg-brand/10 text-brand-fg flex items-center justify-center mx-auto mb-2.5">
              <Store className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-xs text-ink mb-1">Aún no hay líneas agregadas</h4>
            <p className="text-ink-subtle text-xs max-w-md mx-auto">
              Usa el buscador superior (`F2` o `Ctrl+K`) o los accesos de Alta Rotación para agregar productos a la cotización.
            </p>
          </div>
        ) : (
          <>
            {/* Vista Tabla ERP (Tablet / Desktop) */}
            <div className="hidden md:block overflow-x-auto border border-line rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface-2/80 border-b border-line text-ink-muted uppercase font-mono text-[10px]">
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">Descripción del Producto</th>
                    <th className="py-2.5 px-3 text-center">Stock</th>
                    <th className="py-2.5 px-3 text-center">Cant.</th>
                    <th className="py-2.5 px-3 text-right">P. Lista</th>
                    <th className="py-2.5 px-3 text-right">Dscto.</th>
                    <th className="py-2.5 px-3 text-right">P. Unit.</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                    <th className="py-2.5 px-3 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {lineCalculations.map((item, idx) => {
                    const stockAvailable = item.matchingProd ? item.matchingProd.stock : null;
                    return (
                      <tr key={item.sku} className="hover:bg-surface-2/50 transition-colors">
                        <td className="py-2.5 px-3 text-center font-mono text-ink-subtle">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono font-extrabold text-brand-fg whitespace-nowrap">{item.sku}</td>
                        <td className="py-2.5 px-3 font-semibold text-ink max-w-[260px] truncate" title={item.name}>
                          {item.name}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {stockAvailable !== null ? (
                            <span className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              stockAvailable <= 0
                                ? "bg-danger-soft text-danger-fg"
                                : "bg-surface-2 text-ink-muted"
                            }`}>
                              {stockAvailable} und
                            </span>
                          ) : (
                            <span className="text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center bg-surface border border-line rounded-xl px-1 mx-auto">
                            <button
                              type="button"
                              onClick={() => {
                                setQtyDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[item.sku];
                                  return next;
                                });
                                onUpdateQty(item.sku, Math.max(1, item.qty - 1));
                              }}
                              className="px-2 py-1 text-ink-muted hover:text-brand-fg font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={qtyDrafts[item.sku] !== undefined ? qtyDrafts[item.sku] : String(item.qty)}
                              onChange={(e) => {
                                const raw = e.target.value.replace(/\D/g, "");
                                setQtyDrafts((prev) => ({ ...prev, [item.sku]: raw }));
                                const val = parseInt(raw, 10);
                                if (!isNaN(val) && val > 0) {
                                  onUpdateQty(item.sku, val);
                                }
                              }}
                              onBlur={() => {
                                const raw = qtyDrafts[item.sku];
                                const val = raw !== undefined ? parseInt(raw, 10) : item.qty;
                                if (isNaN(val) || val < 1) {
                                  onUpdateQty(item.sku, 1);
                                }
                                setQtyDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[item.sku];
                                  return next;
                                });
                              }}
                              onFocus={(e) => e.target.select()}
                              className="w-12 text-center text-xs font-mono font-bold text-ink bg-transparent focus-visible:outline-none focus:bg-surface-2 rounded py-0.5"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setQtyDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[item.sku];
                                  return next;
                                });
                                onUpdateQty(item.sku, item.qty + 1);
                              }}
                              className="px-2 py-1 text-ink-muted hover:text-brand-fg font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-ink-muted whitespace-nowrap">
                          S/ {item.basePrice.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                          {item.hasDiscount ? (
                            <span className="text-success-fg font-bold">
                              {item.discountPercent > 0 ? `-${item.discountPercent.toFixed(0)}%` : `-S/ ${item.discountUnit.toFixed(2)}`}
                            </span>
                          ) : (
                            <span className="text-ink-subtle">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-ink whitespace-nowrap">
                          S/ {item.priceFinal.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-extrabold text-ink whitespace-nowrap">
                          S/ {item.lineTotal.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.sku)}
                            className="text-ink-subtle hover:text-danger-fg p-1.5 rounded-lg hover:bg-danger-soft cursor-pointer"
                            title="Eliminar línea"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Vista Tarjetas Compactas (Móvil) */}
            <div className="md:hidden space-y-2.5">
              {lineCalculations.map((item) => {
                const stockAvailable = item.matchingProd ? item.matchingProd.stock : null;
                return (
                  <div key={item.sku} className="p-3 bg-surface-2/40 border border-line rounded-2xl space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-extrabold text-brand-fg">{item.sku}</span>
                          {stockAvailable !== null && (
                            <span className="text-[10px] font-mono text-ink-subtle">Stock: {stockAvailable}</span>
                          )}
                        </div>
                        <h4 className="text-xs font-bold text-ink truncate">{item.name}</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.sku)}
                        className="text-ink-subtle hover:text-danger-fg p-1 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center bg-surface border border-line rounded-xl px-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.sku, Math.max(1, item.qty - 1))}
                          className="px-2 py-1 text-ink-muted font-bold"
                        >
                          -
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          value={qtyDrafts[item.sku] !== undefined ? qtyDrafts[item.sku] : String(item.qty)}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, "");
                            setQtyDrafts((prev) => ({ ...prev, [item.sku]: raw }));
                            const val = parseInt(raw, 10);
                            if (!isNaN(val) && val > 0) onUpdateQty(item.sku, val);
                          }}
                          onBlur={() => {
                            const raw = qtyDrafts[item.sku];
                            const val = raw !== undefined ? parseInt(raw, 10) : item.qty;
                            if (isNaN(val) || val < 1) onUpdateQty(item.sku, 1);
                            setQtyDrafts((prev) => {
                              const next = { ...prev };
                              delete next[item.sku];
                              return next;
                            });
                          }}
                          className="w-10 text-center text-xs font-mono font-bold text-ink bg-transparent"
                        />
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.sku, item.qty + 1)}
                          className="px-2 py-1 text-ink-muted font-bold"
                        >
                          +
                        </button>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-mono font-extrabold text-ink">S/ {item.lineTotal.toFixed(2)}</div>
                        <div className="text-[10px] font-mono text-ink-subtle">S/ {item.priceFinal.toFixed(2)} c/u</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* 3. PIE DEL DOCUMENTO ERP (Observaciones + Resumen Financiero + Acciones) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-2.5">
          <label className="text-xs font-extrabold text-ink uppercase tracking-wide block">
            Observaciones / Notas Comerciales
          </label>
          <textarea
            rows={4}
            placeholder="Ej. Tiempo de entrega, agencia de transporte, condiciones especiales..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2.5 text-xs text-ink focus-visible:outline-none resize-none"
          />
          <p className="text-[11px] text-ink-subtle">
            El número correlativo definitivo de la serie <strong className="font-mono text-ink">{sellerSeries}</strong> se asignará al guardar la cotización.
          </p>
        </div>

        <div className="lg:col-span-5 bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
          <h3 className="font-extrabold text-sm text-ink font-display pb-2.5 border-b border-line flex items-center justify-between">
            <span>Resumen Financiero</span>
            <span className="text-micro text-ink-subtle font-mono uppercase">{currency === "USD" ? "Dólares (USD)" : "Soles (PEN)"}</span>
          </h3>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between text-ink-muted">
              <span>Precio de Lista Bruto:</span>
              <span className="font-mono font-medium text-ink">S/ {grossTotal.toFixed(2)}</span>
            </div>

            {totalSavings > 0 && (
              <div className="flex items-center justify-between p-2 rounded-xl bg-success-soft/70 border border-success/20 text-success-fg">
                <span className="font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  Descuento Aplicado:
                </span>
                <span className="font-mono font-extrabold">- S/ {totalSavings.toFixed(2)}</span>
              </div>
            )}

            <div className="flex items-center justify-between text-ink-muted">
              <span>Subtotal Neto:</span>
              <span className="font-mono font-bold text-ink">S/ {subtotal.toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between text-ink-muted">
              <span>IGV ({igvPercent}%):</span>
              <span className="font-mono font-bold text-ink">S/ {igv.toFixed(2)}</span>
            </div>
            <div className="pt-2.5 border-t border-line flex items-baseline justify-between">
              <div>
                <span className="font-extrabold text-ink text-xs uppercase block">TOTAL COTIZACIÓN:</span>
                {totalSavings > 0 && (
                  <span className="text-[11px] text-success-fg font-semibold">
                    Ahorro {globalDiscountPercent.toFixed(1)}%
                  </span>
                )}
              </div>
              <span className="font-black font-mono text-brand-fg text-2xl">
                S/ {total.toFixed(2)}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-danger-soft border border-danger/30 text-danger-fg rounded-xl text-xs flex items-start gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleSave("Pendiente")}
              disabled={isSaving || budgetItems.length === 0}
              className="w-full bg-surface-2 hover:bg-surface-3 text-ink font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 border border-line"
            >
              <span>{isSaving ? "Guardando..." : "Guardar Borrador"}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSave("Aceptada")}
              disabled={isSaving || budgetItems.length === 0}
              className="w-full bg-brand hover:bg-brand/90 text-brand-contrast font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md shadow-brand/30 disabled:opacity-50"
            >
              <span>{isSaving ? "Procesando..." : "Emitir Cotización"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Compartir Cotización por WhatsApp / Descargar PDF */}
      {isShareModalOpen && savedQuoteForShare && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-line rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden text-left animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-brand/10 border-b border-line p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-brand text-brand-contrast flex items-center justify-center shrink-0 shadow-md shadow-brand/20">
                  <Check className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-ink font-display">
                    ¡Cotización Registrada con Éxito!
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono font-bold text-xs text-brand-fg bg-brand/15 px-2 py-0.5 rounded-md">
                      {savedQuoteForShare.id}
                    </span>
                    <span className="text-micro text-ink-subtle">
                      Estado: <span className="font-bold text-ink">{savedQuoteForShare.status}</span>
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsShareModalOpen(false)}
                className="p-1.5 text-ink-subtle hover:text-ink rounded-xl hover:bg-surface-2 transition-colors cursor-pointer"
                title="Cerrar modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              {/* Summary Card */}
              <div className="bg-surface-2 border border-line rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-muted">Cliente / Razón Social:</span>
                  <span className="font-bold text-ink truncate max-w-[240px]">{savedQuoteForShare.clientName}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-muted">Documento (RUC/DNI):</span>
                  <span className="font-mono font-semibold text-ink">{savedQuoteForShare.clientDoc || "S/D"}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-muted">Total Cotizado:</span>
                  <span className="font-mono font-black text-brand-fg text-sm">
                    S/ {Number(savedQuoteForShare.total).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-muted">Ítems incluidos:</span>
                  <span className="font-bold text-ink">{savedQuoteForShare.items?.length || 0} repuestos</span>
                </div>
              </div>

              {/* Destination WhatsApp Phone Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink uppercase tracking-wide flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Número de WhatsApp del Cliente
                  </span>
                  <span className="text-micro font-normal text-ink-subtle font-mono">Perú (+51)</span>
                </label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" />
                  <input
                    type="text"
                    placeholder="Ej. 987654321 o 51987654321"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full bg-surface-2 hover:bg-surface-3 focus:bg-surface border border-line focus:border-brand rounded-xl pl-10 pr-4 py-2.5 text-xs text-ink font-mono font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20 transition-all"
                  />
                </div>
                <p className="text-[11px] text-ink-subtle">
                  Puede ingresar o corregir el teléfono para enviar la cotización directamente por WhatsApp.
                </p>
              </div>

              {/* Feedback Alert */}
              {shareFeedback && (
                <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  shareFeedback.type === "success" 
                    ? "bg-success-soft border-success/30 text-success-fg" 
                    : "bg-surface-2 border-brand/30 text-ink"
                }`}>
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-brand-fg" />
                  <span className="font-medium leading-relaxed">{shareFeedback.message}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="space-y-2.5 pt-1">
                {/* Primary WhatsApp Action */}
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  disabled={isSharingWhatsApp}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3 px-5 rounded-2xl flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-600/30 text-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>{isSharingWhatsApp ? "Procesando WhatsApp..." : "Compartir por WhatsApp (PDF)"}</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  {/* Download PDF Button */}
                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    className="bg-surface-2 hover:bg-surface-3 border border-line text-ink font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 text-xs transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-brand-fg" />
                    <span>Descargar PDF</span>
                  </button>

                  {/* Copy WhatsApp Message */}
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="bg-surface-2 hover:bg-surface-3 border border-line text-ink font-bold py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 text-xs transition-all cursor-pointer"
                  >
                    {copiedMessage ? (
                      <>
                        <CheckCheck className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-600 font-bold">¡Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-ink-subtle" />
                        <span>Copiar Mensaje</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Finalize and Start New Quote */}
                <button
                  type="button"
                  onClick={handleCloseAndNewQuote}
                  className="w-full bg-surface hover:bg-surface-2 border border-line text-ink-muted hover:text-ink font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer mt-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Cerrar y Nueva Cotización</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
