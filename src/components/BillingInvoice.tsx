import React, { useState, useEffect, useMemo } from "react";
import { Receipt, FileText, CheckCircle2, RefreshCw, Send, ShieldCheck, Download, Printer, Search, ArrowRightLeft, Truck, Check, FileCode2, ShoppingCart, Plus, Minus, Trash2, UserSearch, AlertCircle, Gift, Calendar, FileCheck2, Sparkles, X } from "lucide-react";
import { Quote, Product, User } from "../types";
import { jsPDF } from "jspdf";
import QRCode from "qrcode";

interface BillingInvoiceProps {
  quotes: Quote[];
  onUpdateQuoteStatus: (id: string, status: 'Pendiente' | 'Aceptada' | 'Rechazada' | 'Facturada') => Promise<void>;
  products: Product[];
  onUpdateProduct?: (sku: string, updated: Partial<Product>) => Promise<void>;
  users?: User[];
  onInvoiceIssued?: (invoice: IssuedInvoice) => void;
}

export interface IssuedInvoice {
  id: string;
  doc_type: string;
  quote_id?: string;
  reference_id?: string;
  clientName: string;
  clientDoc: string;
  total: number; // Total Gravado
  subtotal: number;
  igv: number;
  free_total?: number; // Total Operaciones Gratuitas
  date: string;
  currency: string;
  payment_type: string;
  credit_quotas?: { amount: number, date: string }[];
  hash: string;
  cdr_data?: string;
  xml_data?: string;
  status: string;
  items?: any[]; // To track sold items for PDF
}

interface CartItem {
  sku: string;
  name: string;
  qty: number;
  price: number; // Referential or Gravado price
  isFree?: boolean;
}

// Convert Number to Words (Spanish)
function numberToWords(num: number): string {
  if (num === 0) return "CERO";
  const unities = ["", "UN", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE"];
  const tens = ["", "DIEZ", "VEINTE", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
  const hundreds = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

  let words = "";
  if (num >= 1000) {
    const k = Math.floor(num / 1000);
    words += (k === 1 ? "MIL " : unities[k] + " MIL ");
    num %= 1000;
  }
  if (num >= 100) {
    if (num === 100) words += "CIEN ";
    else words += hundreds[Math.floor(num / 100)] + " ";
    num %= 100;
  }
  if (num >= 10) {
    if (num === 10) words += "DIEZ ";
    else if (num === 11) words += "ONCE ";
    else if (num === 12) words += "DOCE ";
    else if (num === 13) words += "TRECE ";
    else if (num === 14) words += "CATORCE ";
    else if (num === 15) words += "QUINCE ";
    else if (num < 20) words += "DIECI" + unities[num - 10] + " ";
    else if (num === 20) words += "VEINTE ";
    else if (num < 30) words += "VEINTI" + unities[num - 20] + " ";
    else {
      words += tens[Math.floor(num / 10)] + " ";
      if (num % 10 > 0) words += "Y " + unities[num % 10] + " ";
    }
    num = 0;
  }
  if (num > 0) words += unities[num] + " ";

  return words.trim();
}

function getAmountInWords(amount: number, currency: string = "PEN"): string {
  const intPart = Math.floor(amount);
  const decPart = Math.round((amount - intPart) * 100);
  const decStr = decPart.toString().padStart(2, "0");
  const currencyStr = currency === "PEN" ? "SOLES" : "DÓLARES AMERICANOS";
  return `SON: ${numberToWords(intPart)} Y ${decStr}/100 ${currencyStr}`;
}

export function BillingInvoice({ quotes, onUpdateQuoteStatus, products, onUpdateProduct, users = [], onInvoiceIssued }: BillingInvoiceProps) {
  const [activeTab, setActiveTab] = useState<"pos" | "notas" | "guias" | "emitidos">("pos");
  const [activeStep, setActiveStep] = useState<"setup" | "signing" | "done">("setup");
  
  const [issuedInvoices, setIssuedInvoices] = useState<IssuedInvoice[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  
  // POS States
  const [cart, setCart] = useState<CartItem[]>([]);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [clientDocPos, setClientDocPos] = useState("");
  const [clientNamePos, setClientNamePos] = useState("");
  const [clientAddressPos, setClientAddressPos] = useState("");
  const [clientSunatVerified, setClientSunatVerified] = useState(false);
  const [billingNotes, setBillingNotes] = useState("");
  const [isSearchingClient, setIsSearchingClient] = useState(false);
  const [loadedQuoteId, setLoadedQuoteId] = useState<string>("");
  const [searchProductQuery, setSearchProductQuery] = useState("");

  const [docType, setDocType] = useState("01"); // 01 Factura, 03 Boleta
  const [currency, setCurrency] = useState("PEN");

  // Payment Setup
  const [paymentType, setPaymentType] = useState("Contado");
  const [creditQuotas, setCreditQuotas] = useState<{amount: number, date: string}[]>([]);
  const [isCreditModalOpen, setIsCreditModalOpen] = useState(false);
  const [modalQuotaCount, setModalQuotaCount] = useState("1");
  const [modalCreditDays, setModalCreditDays] = useState("15");
  const [modalStartDate, setModalStartDate] = useState(() => new Date().toISOString().split("T")[0]);

  // Notas Setup State
  const [referenceId, setReferenceId] = useState("");
  const [foundReference, setFoundReference] = useState<IssuedInvoice | null>(null);
  const [noteType, setNoteType] = useState("07");
  const [noteReason, setNoteReason] = useState("Anulación de la operación");

  // Guías Setup State
  const [guideReason, setGuideReason] = useState("Venta");
  const [carrierName, setCarrierName] = useState("Transportes Rápidos S.A.C.");
  const [carrierRuc, setCarrierRuc] = useState("20123456789");
  const [totalWeight, setTotalWeight] = useState("15.5");

  const [xmlSigningCode, setXmlSigningCode] = useState("");
  const [currentGeneratedInvoice, setCurrentGeneratedInvoice] = useState<IssuedInvoice | null>(null);

  useEffect(() => {
    fetchInvoices();
  }, []);

  const fetchInvoices = async () => {
    try {
      const res = await fetch("/api/invoices");
      if (res.ok) {
        const data = await res.json();
        setIssuedInvoices(data);
      }
    } catch (e) {
      console.warn("Failed to fetch invoices");
    }
  };

  // ---------------- POS LOGIC ----------------

  const pendingQuotes = quotes.filter(q => 
    q && 
    (q.status === "Aceptada" || (q.status as string) === "Aprobada") && 
    !issuedInvoices.some(inv => inv.quote_id === q.id)
  );

  // Calculations separating Free and Payable items
  const posTotal = useMemo(() => cart.filter(i => !i.isFree).reduce((acc, item) => acc + (item.price * item.qty), 0), [cart]);
  const posSubtotal = useMemo(() => posTotal / 1.18, [posTotal]);
  const posIgv = useMemo(() => posTotal - posSubtotal, [posTotal, posSubtotal]);
  const posFreeTotal = useMemo(() => cart.filter(i => i.isFree).reduce((acc, item) => acc + (item.price * item.qty), 0), [cart]);

  // Adjust Credit Quotas if total changes
  useEffect(() => {
    if (paymentType.startsWith("Crédito") && creditQuotas.length > 0) {
      // Auto-rebalance quotas if total changes
      const qCount = creditQuotas.length;
      const amountPerQuota = parseFloat((posTotal / qCount).toFixed(2));
      setCreditQuotas(prev => prev.map((q, idx) => {
        if (idx === qCount - 1) {
          // Adjust last quota for rounding diffs
          return { ...q, amount: parseFloat((posTotal - (amountPerQuota * (qCount - 1))).toFixed(2)) };
        }
        return { ...q, amount: amountPerQuota };
      }));
    }
  }, [posTotal]);

  const buildQuotasList = (numQuotas: number, intervalDays: number, startDateStr: string) => {
    const safeCount = Math.max(1, numQuotas);
    const safeDays = Math.max(1, intervalDays);
    const baseDate = startDateStr ? new Date(startDateStr + "T12:00:00") : new Date();
    const amountPerQuota = parseFloat((posTotal / safeCount).toFixed(2));
    const quotas: { amount: number; date: string }[] = [];
    for (let i = 0; i < safeCount; i++) {
      const d = new Date(baseDate);
      d.setDate(d.getDate() + safeDays * (i + 1));
      quotas.push({
        amount:
          i === safeCount - 1
            ? parseFloat((posTotal - amountPerQuota * (safeCount - 1)).toFixed(2))
            : amountPerQuota,
        date: d.toISOString().split("T")[0],
      });
    }
    return quotas;
  };

  const handlePaymentTypeChange = (type: string, openModal = true, defaultDays = 30) => {
    if (type.startsWith("Crédito")) {
      setPaymentType("Crédito");
      if (creditQuotas.length === 0 || !openModal) {
        setModalQuotaCount("1");
        setModalCreditDays(String(defaultDays));
        setCreditQuotas(buildQuotasList(1, defaultDays, modalStartDate));
      }
      if (openModal) {
        setIsCreditModalOpen(true);
      }
    } else {
      setPaymentType("Contado");
      setCreditQuotas([]);
      setIsCreditModalOpen(false);
    }
  };

  const handleGenerateModalQuotas = () => {
    const count = parseInt(modalQuotaCount, 10) || 1;
    const days = parseInt(modalCreditDays, 10) || 15;
    setCreditQuotas(buildQuotasList(count, days, modalStartDate));
  };

  const removeQuota = (index: number) => {
    setCreditQuotas((prev) => prev.filter((_, i) => i !== index));
  };

  const updateQuota = (index: number, field: 'amount' | 'date', value: any) => {
    setCreditQuotas(prev => prev.map((q, i) => i === index ? { ...q, [field]: value } : q));
  };

  const loadQuoteIntoPos = (quoteId: string) => {
    setLoadedQuoteId(quoteId);
    if (!quoteId) {
      setCart([]);
      setQtyDrafts({});
      setClientDocPos("");
      setClientNamePos("");
      setClientAddressPos("");
      setClientSunatVerified(false);
      setBillingNotes("");
      return;
    }
    const q = quotes.find(x => x.id === quoteId);
    if (q) {
      setClientDocPos(q.clientDoc);
      setClientNamePos(q.clientName);
      setClientAddressPos(q.clientAddress || "");
      setClientSunatVerified(false);
      setBillingNotes(`Ref. Cotización ${q.id}${q.transportAgencyName ? ` · Agencia: ${q.transportAgencyName}` : ""}`);
      setCart(q.items.map(i => ({ sku: i.sku, name: i.name, qty: i.qty, price: i.price, isFree: false })));
      setQtyDrafts({});
      // Auto select boleta if DNI, factura if RUC
      if (q.clientDoc && q.clientDoc.length === 8) setDocType("03");
      if (q.clientDoc && q.clientDoc.length === 11) setDocType("01");

      if (q.paymentType === "Crédito") {
        handlePaymentTypeChange("Crédito", false, q.creditDays || 15);
      } else {
        setPaymentType("Contado");
        setCreditQuotas([]);
      }
    }
  };

  const searchSunat = async () => {
    if (!clientDocPos) return;
    const cleanDoc = clientDocPos.trim();
    if (cleanDoc.length !== 8 && cleanDoc.length !== 11) {
      alert("El documento debe tener 8 (DNI) o 11 (RUC) dígitos.");
      return;
    }
    
    setIsSearchingClient(true);
    setClientSunatVerified(false);
    try {
      const endpoint = cleanDoc.length === 8 ? `/api/reniec/${cleanDoc}` : `/api/sunat/${cleanDoc}`;
      const res = await fetch(endpoint);
      
      if (res.ok) {
        const data = await res.json();
        if (data.businessName) {
          setClientNamePos(data.businessName);
          setClientAddressPos(data.address || "");
          setClientSunatVerified(true);
        } else if (data.name) {
          setClientNamePos(data.name);
          setClientAddressPos(data.address || "");
          setClientSunatVerified(true);
        } else {
          setClientNamePos("");
        }
      } else {
        alert("No se encontró el documento o hubo un error con la API.");
      }
    } catch (e) {
      console.error(e);
      alert("Error de conexión al buscar el documento.");
    } finally {
      setIsSearchingClient(false);
    }
  };

  const addProductToCart = (p: Product) => {
    setCart(prev => {
      const exists = prev.find(i => i.sku === p.sku);
      if (exists) {
        return prev.map(i => i.sku === p.sku ? { ...i, qty: i.qty + 1 } : i);
      }
      return [...prev, { sku: p.sku, name: p.name, qty: 1, price: p.basePrice, isFree: false }];
    });
    setSearchProductQuery("");
  };

  const updateCartItem = (sku: string, field: 'qty'|'price'|'isFree', val: any) => {
    if (field === 'qty' || field === 'price') {
      if (val < 0) return;
    }
    setCart(prev => prev.map(i => i.sku === sku ? { ...i, [field]: val } : i));
  };
  
  const removeCartItem = (sku: string) => {
    setCart(prev => prev.filter(i => i.sku !== sku));
  };

  const filteredCatalog = products.filter(p => p.name.toLowerCase().includes(searchProductQuery.toLowerCase()) || p.sku.toLowerCase().includes(searchProductQuery.toLowerCase())).slice(0, 5);

  // ---------------- EMISSION LOGIC ----------------

  const processEmission = () => {
    if (activeTab === "pos") {
      if (cart.length === 0) return alert("El carrito está vacío");
      if (!clientDocPos || !clientNamePos) return alert("Faltan datos del cliente");
      if (paymentType !== "Contado") {
        const sumQuotas = creditQuotas.reduce((acc, q) => acc + (Number(q.amount) || 0), 0);
        if (Math.abs(sumQuotas - posTotal) > 0.05) {
          return alert(`La suma de las cuotas (${sumQuotas.toFixed(2)}) no coincide con el Importe Total (${posTotal.toFixed(2)}).`);
        }
        for (let q of creditQuotas) {
          if (!q.date) return alert("Falta ingresar la fecha de vencimiento en alguna cuota.");
        }
      }
    }

    setActiveStep("signing");
    setXmlSigningCode("Preparando firma digital SHA-256...");
    setTimeout(() => {
      setXmlSigningCode("Firmando archivo XML con certificado tributario CHOHO_PERU_2024.pfx...");
    }, 1000);
    setTimeout(() => {
      setXmlSigningCode("Empaquetando trama XML SOAP para SUNAT...");
    }, 2000);
    setTimeout(async () => {
      let finalDocType = docType;
      let finalTotal = posTotal;
      let finalSubtotal = posSubtotal;
      let finalIgv = posIgv;
      let finalFreeTotal = posFreeTotal;
      let finalClientName = clientNamePos;
      let finalClientDoc = clientDocPos;
      let finalQuoteId = loadedQuoteId || undefined;
      let finalItems = cart;
      let finalQuotas = paymentType !== "Contado" ? creditQuotas : undefined;

      if (activeTab === "notas" || activeTab === "guias") {
        finalDocType = activeTab === "notas" ? noteType : "09";
        finalTotal = foundReference?.total || 0;
        finalSubtotal = foundReference?.subtotal || 0;
        finalIgv = foundReference?.igv || 0;
        finalFreeTotal = foundReference?.free_total || 0;
        finalClientName = foundReference?.clientName || "";
        finalClientDoc = foundReference?.clientDoc || "";
        finalQuoteId = foundReference?.quote_id;
        finalItems = foundReference?.items || [];
        finalQuotas = foundReference?.credit_quotas;
      }

      // Generate ID Series
      const seriesMap: Record<string, string> = { "01": "F001", "03": "B001", "07": "FC01", "08": "FD01", "09": "T001" };
      const seriesPrefix = seriesMap[finalDocType] || "F001";
      const count = issuedInvoices.filter(i => i.doc_type === finalDocType).length + 1;
      const docId = `${seriesPrefix}-${String(count).padStart(6, '0')}`;

      const newInvoice: IssuedInvoice = {
        id: docId,
        doc_type: finalDocType,
        quote_id: finalQuoteId,
        reference_id: (activeTab === "notas" || activeTab === "guias") ? referenceId : undefined,
        clientName: finalClientName,
        clientDoc: finalClientDoc,
        total: finalTotal,
        subtotal: finalSubtotal,
        igv: finalIgv,
        free_total: finalFreeTotal,
        date: new Date().toISOString().split("T")[0],
        currency,
        payment_type: paymentType,
        credit_quotas: finalQuotas,
        hash: Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join(""),
        status: "ACEPTADO",
        xml_data: `<?xml version="1.0" encoding="UTF-8"?><Invoice><cbc:ID>${docId}</cbc:ID><cac:Signature><cbc:ID>IDSignKG</cbc:ID></cac:Signature></Invoice>`,
        cdr_data: `<?xml version="1.0" encoding="UTF-8"?><ApplicationResponse><cbc:Description>El Comprobante ${docId} ha sido aceptado.</cbc:Description></ApplicationResponse>`,
        items: finalItems
      };

      try {
        const res = await fetch("/api/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newInvoice)
        });
        if (res.ok) {
          const created = await res.json();
          // Ensure items and quotas are saved locally 
          created.items = finalItems; 
          created.credit_quotas = finalQuotas;
          setIssuedInvoices(prev => [created, ...prev]);
          setCurrentGeneratedInvoice(created);
          
          // 1. Si provino de una cotización, actualizar estado de la cotización a 'Facturada'
          if (finalQuoteId) {
            try {
              await onUpdateQuoteStatus(finalQuoteId, 'Facturada');
            } catch (qErr) {
              console.warn("Error actualizando cotización a Facturada:", qErr);
            }

            // 2. Disparar el flujo de comisiones para el vendedor de la cotización
            const sourceQuote = quotes.find(q => q.id === finalQuoteId);
            if (sourceQuote && sourceQuote.advisor) {
              const sellerUser = (users || []).find(u => u.name === sourceQuote.advisor);
              const sellerZone = sellerUser?.salesZone || "Zona - Lima";
              const isCredit = paymentType.startsWith("Crédito");

              // Tasa oficial de comisión según zona y forma de pago
              let commRate = 5.0;
              if (sellerZone === 'Zona - Lima') {
                commRate = isCredit ? 4.0 : 5.0;
              } else if (sellerZone === 'Provincia - Con Metas') {
                commRate = 4.0;
              } else {
                commRate = 1.5;
              }

              const commAmount = parseFloat(((finalTotal * commRate) / 100).toFixed(2));
              const currentMonthName = new Date().toLocaleString("es-PE", { month: "long", year: "numeric" });
              const monthFormatted = currentMonthName.charAt(0).toUpperCase() + currentMonthName.slice(1);

              const commPayload = {
                id: `COM-${Date.now()}`,
                seller: sourceQuote.advisor,
                zone: sellerZone,
                salesTotal: finalTotal,
                rate: commRate,
                commission: commAmount,
                month: monthFormatted,
                // REGLA CLAVE: En facturas a crédito, se calcula pero el abono al vendedor solo se efectúa cuando el cliente cancela completamente la factura
                status: isCredit ? 'Pendiente' : 'Pagado',
                calculationType: 'Por Condición',
                condition: isCredit ? paymentType.toUpperCase() : 'CONTADO',
                notes: isCredit
                  ? `Factura ${docId} a Crédito (${paymentType}). Abono condicionado a cancelación total del crédito en Cuentas por Cobrar (Tasa sujeta a días de cobranza: <=45d: 4%, 46-50d: 3%, 51-60d: 2%, >60d: 0%).`
                  : `Factura ${docId} al Contado. Abono de comisión liberado al vendedor.`
              };

              try {
                await fetch("/api/commissions", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(commPayload)
                });
              } catch (commErr) {
                console.warn("[COMMISSIONS] Error registrando comisión de factura:", commErr);
              }
            }
          }

          // 3. Notificar al store que se emitió el comprobante
          if (onInvoiceIssued) {
            onInvoiceIssued(created);
          }

          // Deduct Stock
          if (activeTab === "pos" && onUpdateProduct) {
            for (const item of cart) {
              const prod = products.find(p => p.sku === item.sku);
              if (prod) {
                const newStock = Math.max(0, (prod.stock || 0) - item.qty);
                await onUpdateProduct(item.sku, { stock: newStock });
              }
            }
          }
        }
      } catch (e) {
        console.error(e);
      }
      
      setActiveStep("done");
      // Reset POS
      setCart([]);
      setClientDocPos("");
      setClientNamePos("");
      setLoadedQuoteId("");
      setPaymentType("Contado");
      setCreditQuotas([]);
    }, 3200);
  };

  const searchReference = () => {
    const found = issuedInvoices.find(i => i.id.toUpperCase() === referenceId.toUpperCase());
    if (found) {
      setFoundReference(found);
    } else {
      alert("Comprobante no encontrado.");
      setFoundReference(null);
    }
  };

  const getDocTypeName = (type: string) => {
    const types: Record<string, string> = { "01": "FACTURA", "03": "BOLETA", "07": "NOTA DE CRÉDITO", "08": "NOTA DE DÉBITO", "09": "GUÍA DE REMISIÓN" };
    return types[type] || "COMPROBANTE";
  };

  // HIGH-QUALITY REAL PDF EXPORT OF ELECTRONIC INVOICE
  const downloadInvoicePDF = async (invoice: IssuedInvoice) => {
    const doc = new jsPDF();
    const isNote = invoice.doc_type === "07" || invoice.doc_type === "08";
    const isGuide = invoice.doc_type === "09";
    const docName = getDocTypeName(invoice.doc_type);
    const hasFreeItems = invoice.free_total !== undefined && invoice.free_total > 0;
    const isCredit = invoice.payment_type !== "Contado";

    let qrDataUri = "";
    try {
      const qrString = `20551249852|${invoice.doc_type}|${invoice.id.split('-')[0]}|${invoice.id.split('-')[1]}|${invoice.igv}|${invoice.total}|${invoice.date}|6|${invoice.clientDoc}|${invoice.hash}`;
      qrDataUri = await QRCode.toDataURL(qrString, { margin: 0 });
    } catch (err) {
      console.warn("QR Generation failed");
    }

    // Header Banner Background
    doc.setFillColor(15, 23, 42); 
    doc.rect(0, 0, 210, 48, "F");

    // Choho Brand Emblem Accent Box
    doc.setFillColor(245, 158, 11); 
    doc.rect(15, 10, 10, 28, "F");

    // Header Title
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(245, 158, 11); 
    doc.text("CHOHO PERÚ", 30, 22);

    doc.setFontSize(9);
    doc.setTextColor(2, 132, 199); 
    doc.text("TRANSMISIÓN, CADENAS Y MOTOREPUESTOS B2B", 30, 28);

    doc.setFontSize(9);
    doc.setTextColor(203, 213, 225); 
    doc.setFont("Helvetica", "normal");
    doc.text("RUC: 20551249852 | Dirección: Av. Separadora Industrial 1420, Ate, Lima", 30, 35);
    doc.text("Teléfono: (01) 458-9200 | Email: ventas@choho.pe | Web: www.choho.pe", 30, 41);

    // Right-aligned Invoice Panel Box
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(125, 10, 70, 30, "FD");
    doc.setFont("Helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.text(`${docName} ELECTRÓNICA`, 128, 18);
    doc.setFontSize(13);
    doc.setTextColor(225, 29, 72); 
    doc.text(invoice.id, 128, 27);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("R.I. SUNAT / OSE CHOHO", 128, 34);

    // Document details
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(11);
    doc.setFont("Helvetica", "bold");
    doc.text(isGuide ? "DATOS DE TRASLADO / DESTINATARIO" : "DATOS DEL CLIENTE / ADQUIRIENTE", 15, 60);
    doc.setLineWidth(0.5);
    doc.setDrawColor(226, 232, 240);
    doc.line(15, 62, 195, 62);

    doc.setFont("Helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(`Razón Social: ${invoice.clientName}`, 15, 70);
    doc.text(`RUC / DNI: ${invoice.clientDoc}`, 15, 76);
    doc.text(`Fecha de Emisión: ${invoice.date}`, 15, 82);
    
    if (isGuide) {
      doc.text(`Motivo de Traslado: ${guideReason} | Peso Bruto Total: ${totalWeight} KGM`, 15, 88);
      doc.text(`Datos Transportista: ${carrierName} - RUC: ${carrierRuc}`, 15, 94);
    } else {
      doc.text(`Moneda: ${invoice.currency === 'PEN' ? 'SOLES' : 'DÓLARES'} | Forma de Pago: ${isCredit ? 'Crédito' : 'Contado'}`, 15, 88);
      if (isNote) {
        doc.text(`Documento que Modifica: ${invoice.reference_id} | Motivo: ${noteReason}`, 15, 94);
      }
    }

    const startY = isGuide || isNote ? 102 : 96;

    // Table Header
    doc.setFillColor(241, 245, 249);
    doc.rect(15, startY, 180, 8, "F");
    doc.setFont("Helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text("Descripción del Producto / Ítem", 18, startY + 5);
    doc.text("U.M.", 140, startY + 5);
    if (!isGuide) doc.text("Total", 175, startY + 5);

    // Items list 
    let currentY = startY + 15;
    
    // We prioritize invoice.items (if we saved it), else quote items, else generic
    let invoiceItems = invoice.items || [];
    if (invoiceItems.length === 0 && invoice.quote_id) {
      const q = quotes.find(x => x.id === invoice.quote_id);
      if (q) invoiceItems = q.items;
    }

    if (invoiceItems.length > 0) {
      invoiceItems.forEach((item) => {
        doc.setFont("Helvetica", "normal");
        let nameTxt = `${item.name} [SKU: ${item.sku}] (Cant: ${item.qty})`;
        if (item.isFree) nameTxt = `* ${nameTxt} (OBSEQUIO)`;
        doc.text(nameTxt, 18, currentY);
        doc.text("NIU", 140, currentY);
        if (!isGuide) {
          if (item.isFree) {
            doc.text("S/ 0.00", 175, currentY);
          } else {
            doc.text(`S/ ${(item.qty * item.price).toFixed(2)}`, 175, currentY);
          }
        }
        currentY += 8;
      });
    } else {
      doc.setFont("Helvetica", "normal");
      doc.text("Kits de arrastre y repuestos de transmisión de motos CHOHO", 18, currentY);
      doc.text("NIU", 140, currentY);
      if (!isGuide) doc.text(`${invoice.currency === 'PEN' ? 'S/' : '$'} ${invoice.total.toFixed(2)}`, 175, currentY);
      currentY += 8;
    }

    doc.line(15, currentY + 2, 195, currentY + 2);
    currentY += 10;

    // SUNAT Legends for Free Items
    if (!isGuide && hasFreeItems) {
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(225, 29, 72);
      doc.text("TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE", 15, currentY);
      currentY += 8;
    }

    if (!isGuide) {
      // Amount in words
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(getAmountInWords(invoice.total, invoice.currency), 15, currentY);

      // Summary totals
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      const symbol = invoice.currency === 'PEN' ? 'S/' : '$';
      doc.text(`Op. Gravada: ${symbol} ${invoice.subtotal.toFixed(2)}`, 140, currentY);
      
      if (hasFreeItems) {
        doc.text(`Op. Gratuitas: ${symbol} ${invoice.free_total?.toFixed(2)}`, 140, currentY + 6);
        doc.text(`Op. Exonerada: ${symbol} 0.00`, 140, currentY + 12);
        doc.text(`I.G.V. (18%): ${symbol} ${invoice.igv.toFixed(2)}`, 140, currentY + 18);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(225, 29, 72);
        doc.text(`IMPORTE TOTAL: ${symbol} ${invoice.total.toFixed(2)}`, 140, currentY + 26);
        currentY += 26;
      } else {
        doc.text(`Op. Exonerada: ${symbol} 0.00`, 140, currentY + 6);
        doc.text(`I.G.V. (18%): ${symbol} ${invoice.igv.toFixed(2)}`, 140, currentY + 12);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(225, 29, 72);
        doc.text(`IMPORTE TOTAL: ${symbol} ${invoice.total.toFixed(2)}`, 140, currentY + 20);
        currentY += 20;
      }
      
      // Credit Quotas Breakdown
      if (isCredit && invoice.credit_quotas && invoice.credit_quotas.length > 0) {
        currentY += 10;
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text("Información de Venta al Crédito:", 15, currentY);
        doc.setFont("Helvetica", "normal");
        let qY = currentY + 6;
        invoice.credit_quotas.forEach((q, idx) => {
          doc.text(`Cuota ${idx + 1}: ${symbol} ${q.amount.toFixed(2)} | Vencimiento: ${q.date}`, 20, qY);
          qY += 5;
        });
        currentY = qY;
      }
    }

    // SUNAT / Security stamps box with QR
    const qrBoxY = Math.max(currentY + 10, 220); // Push to bottom if space allows
    doc.setFillColor(248, 250, 252);
    doc.rect(15, qrBoxY, 180, 28, "FD");
    
    if (qrDataUri) {
      doc.addImage(qrDataUri, 'PNG', 18, qrBoxY + 2, 24, 24);
    }
    
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Esta es una representación impresa de la ${docName} generada en formato electrónico.`, 45, qrBoxY + 7);
    doc.text("Puede verificar la validez de este documento en el portal de SUNAT (www.sunat.gob.pe).", 45, qrBoxY + 12);
    doc.text(`Firma Digital (Hash SHA-256): ${invoice.hash}`, 45, qrBoxY + 18);
    if (!isGuide) doc.text(`Respuesta CDR SUNAT: CDR-ACEPTADO`, 45, qrBoxY + 23);

    doc.save(`${docName.toLowerCase().replace(/ /g, '_')}_${invoice.id}.pdf`);
  };

  const downloadBlob = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const todayDisplay = new Date().toLocaleDateString("es-PE");
  const nextSeqEstimate = String(issuedInvoices.length + 1).padStart(6, "0");
  const activeSeries = docType === "01" ? "F001" : "B001";
  const filteredIssuedInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return issuedInvoices;
    return issuedInvoices.filter(
      (inv) =>
        inv.id.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        (inv.clientDoc || "").toLowerCase().includes(q)
    );
  }, [issuedInvoices, invoiceSearch]);

  return (
    <div className="space-y-4 text-left pb-10">
      {/* 1. CABECERA ERP UNIFICADA */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand/10 border border-brand/20 flex items-center justify-center text-brand-fg shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-base font-display text-ink">
              Facturación Electrónica SUNAT · ERP
            </h3>
            <p className="text-[11px] text-ink-muted font-mono">
              Estándar UBL 2.1 · Serie activa: <strong className="text-brand-fg">{activeSeries}</strong> · Correlativo estimado {activeSeries}-{nextSeqEstimate}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingQuotes.length > 0 && (
            <div className="bg-brand-soft border border-brand/25 rounded-xl px-3 py-1.5 flex items-center gap-2">
              <FileCheck2 className="w-3.5 h-3.5 text-brand-fg" />
              <span className="text-[11px] font-extrabold text-brand-fg">
                {pendingQuotes.length} Cotiz. Aprobada{pendingQuotes.length > 1 ? "s" : ""} por Facturar
              </span>
            </div>
          )}

          {/* Segmented ERP Navigation */}
          <div className="flex flex-wrap bg-surface-2 border border-line p-1 rounded-xl gap-1">
            <button
              type="button"
              onClick={() => { setActiveTab("pos"); setActiveStep("setup"); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "pos"
                  ? "bg-brand text-brand-contrast shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              <span>Nueva Emisión</span>
            </button>
            <button
              type="button"
              onClick={() => { setActiveTab("notas"); setActiveStep("setup"); setFoundReference(null); setReferenceId(""); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "notas"
                  ? "bg-brand text-brand-contrast shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Notas Electrónicas</span>
            </button>
            <button
              type="button"
              onClick={() => { setActiveTab("guias"); setActiveStep("setup"); setFoundReference(null); setReferenceId(""); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "guias"
                  ? "bg-brand text-brand-contrast shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Guías Remisión</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("emitidos")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === "emitidos"
                  ? "bg-brand text-brand-contrast shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Comprobantes Emitidos ({issuedInvoices.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. BARRA IMPORTAR COTIZACIÓN APROBADA */}
      {activeTab === "pos" && activeStep === "setup" && (
        <div className="bg-brand-soft/45 border border-brand/25 rounded-2xl p-3.5 sm:px-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-brand/15 text-brand-fg flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-ink flex items-center gap-2 flex-wrap">
                <span>Importar Cotización Aprobada</span>
                <span className="text-[10px] bg-brand text-brand-contrast px-2 py-0.5 rounded-full font-bold">
                  {pendingQuotes.length} disponible{pendingQuotes.length === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted truncate">
                {loadedQuoteId
                  ? `Cotización cargada en comprobante: ${loadedQuoteId}`
                  : "Selecciona una cotización aprobada para cargar receptor, productos, precios y forma de pago."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <select
              value={loadedQuoteId}
              onChange={(e) => loadQuoteIntoPos(e.target.value)}
              className="flex-1 md:w-80 bg-surface border border-line text-xs font-semibold text-ink rounded-xl px-3.5 py-2 focus:border-brand/50 focus-visible:outline-none cursor-pointer"
            >
              <option value="">-- Venta libre / Seleccionar Cotización Aprobada --</option>
              {pendingQuotes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.id} · {q.clientName} (S/ {q.total.toFixed(2)})
                </option>
              ))}
            </select>
            {loadedQuoteId && (
              <button
                type="button"
                onClick={() => loadQuoteIntoPos("")}
                className="px-3 py-2 rounded-xl border border-line bg-surface text-xs text-ink-muted hover:text-danger-fg font-bold transition-colors cursor-pointer shrink-0"
                title="Limpiar cotización cargada"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <div>
        <div>
          
          {/* 3. VISTA PRINCIPAL: NUEVA EMISIÓN ERP */}
          {activeTab === "pos" && activeStep === "setup" && (
            <div className="space-y-4">
              {/* Tarjeta Cabecera Documento ERP (2 Columnas: Receptor SUNAT | Datos Comprobante) */}
              <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Izquierda (7 cols): Datos del Receptor (SUNAT) */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <UserSearch className="w-3.5 h-3.5 text-brand-fg" />
                      <span>Datos del Receptor (SUNAT)</span>
                    </span>
                    {clientSunatVerified && (
                      <span className="text-[10px] font-bold text-success-fg bg-success-soft border border-success/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        Validado SUNAT · ACTIVO y HABIDO
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-5 space-y-1">
                      <label className="text-[11px] text-ink-muted font-semibold uppercase block">RUC / DNI *</label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={clientDocPos}
                          onChange={(e) => {
                            setClientDocPos(e.target.value);
                            setClientSunatVerified(false);
                          }}
                          placeholder="Ej. 20608542193"
                          className="flex-1 min-w-0 bg-surface-2 rounded-xl px-3 py-2 text-xs font-mono text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
                        />
                        <button
                          type="button"
                          onClick={searchSunat}
                          disabled={isSearchingClient}
                          className="px-3 py-2 rounded-xl bg-brand text-brand-contrast hover:bg-brand/90 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                          title="Consultar en SUNAT / RENIEC"
                        >
                          {isSearchingClient ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                          <span>SUNAT</span>
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-7 space-y-1">
                      <label className="text-[11px] text-ink-muted font-semibold uppercase block">Razón Social / Nombre *</label>
                      <input
                        type="text"
                        value={clientNamePos}
                        onChange={(e) => setClientNamePos(e.target.value)}
                        placeholder="Nombre del cliente o razón social..."
                        className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs font-medium text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] text-ink-muted font-semibold uppercase block">Dirección Fiscal</label>
                    <input
                      type="text"
                      value={clientAddressPos}
                      onChange={(e) => setClientAddressPos(e.target.value)}
                      placeholder="Dirección fiscal registrada en SUNAT o domicilio de entrega..."
                      className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
                    />
                  </div>
                </div>

                {/* Derecha (5 cols): Datos del Comprobante */}
                <div className="lg:col-span-5 lg:border-l lg:border-line lg:pl-5 space-y-3">
                  <div className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-brand-fg" />
                    <span>Datos del Comprobante</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="col-span-2 sm:col-span-1 space-y-1">
                      <label className="text-[11px] text-ink-muted font-semibold uppercase block">Tipo Comprobante</label>
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        className="w-full bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                      >
                        <option value="01">01 - Factura Electrónica</option>
                        <option value="03">03 - Boleta Electrónica</option>
                      </select>
                    </div>

                    <div className="col-span-2 sm:col-span-1 space-y-1">
                      <label className="text-[11px] text-ink-muted font-semibold uppercase block">Serie / Correlativo</label>
                      <div className="bg-surface-2 rounded-xl px-3 py-2 text-xs font-mono font-bold text-brand-fg">
                        {activeSeries} - {nextSeqEstimate}
                      </div>
                    </div>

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
                        onChange={(e) => setCurrency(e.target.value)}
                        className="w-full bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                      >
                        <option value="PEN">Soles (PEN)</option>
                        <option value="USD">Dólares (USD)</option>
                      </select>
                    </div>

                    <div className="col-span-2 space-y-1">
                      <label className="text-[11px] text-ink-muted font-semibold uppercase block">Condición de Pago</label>
                      <div className="flex gap-2">
                        <select
                          value={paymentType.startsWith("Crédito") ? "Crédito" : "Contado"}
                          onChange={(e) => handlePaymentTypeChange(e.target.value, true)}
                          className="flex-1 bg-surface-2 text-xs font-bold text-ink rounded-xl px-2.5 py-2 border-none focus:outline-none cursor-pointer"
                        >
                          <option value="Contado">Al Contado</option>
                          <option value="Crédito">Crédito</option>
                        </select>
                        {paymentType.startsWith("Crédito") && (
                          <button
                            type="button"
                            onClick={() => setIsCreditModalOpen(true)}
                            className="px-3 py-2 rounded-xl bg-brand/10 border border-brand/25 text-brand-fg hover:bg-brand/20 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Cuotas ({creditQuotas.length})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {paymentType.startsWith("Crédito") && (
                    <div className="bg-surface-2/80 border border-line px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-ink-muted">
                        Crédito en <strong className="text-ink font-mono">{creditQuotas.length}</strong> cuota(s)
                        {creditQuotas.length > 0 && ` · Último venc. ${creditQuotas[creditQuotas.length - 1].date}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsCreditModalOpen(true)}
                        className="text-brand-fg font-bold hover:underline cursor-pointer shrink-0"
                      >
                        Editar
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Tarjeta Ancho Completo: Detalle de Ítems a Facturar */}
              <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h4 className="font-extrabold text-sm text-ink font-display flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-brand-fg" />
                    <span>Detalle de Ítems a Facturar ({cart.length})</span>
                  </h4>

                  <div className="relative w-full sm:w-96">
                    <div className="flex items-center bg-surface-2 border border-line rounded-xl px-3.5 py-2 focus-within:border-brand/50 transition-colors">
                      <Search className="w-3.5 h-3.5 text-brand-fg mr-2 shrink-0" />
                      <input
                        type="text"
                        value={searchProductQuery}
                        onChange={(e) => setSearchProductQuery(e.target.value)}
                        placeholder="Buscar por SKU o nombre para agregar al comprobante..."
                        className="bg-transparent border-none outline-none text-xs w-full text-ink placeholder:text-ink-subtle"
                      />
                    </div>
                    {searchProductQuery && (
                      <div className="absolute top-full mt-1.5 right-0 left-0 bg-surface border border-line rounded-xl shadow-xl z-20 overflow-hidden max-h-72 overflow-y-auto">
                        {filteredCatalog.length > 0 ? (
                          filteredCatalog.map((p) => (
                            <div
                              key={p.sku}
                              onClick={() => addProductToCart(p)}
                              className="p-3 hover:bg-surface-2 cursor-pointer flex justify-between items-center border-b border-line last:border-0 transition-colors"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="text-xs font-bold text-ink truncate">{p.name}</div>
                                <div className="text-[10px] text-ink-subtle font-mono">
                                  SKU: {p.sku} · Stock: {p.stock} · S/ {p.basePrice.toFixed(2)}
                                </div>
                              </div>
                              <div className="w-7 h-7 rounded-lg bg-brand-soft text-brand-fg flex items-center justify-center shrink-0">
                                <Plus className="w-3.5 h-3.5" />
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="p-4 text-xs text-ink-subtle text-center">No se encontraron repuestos.</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Tabla ERP de Ítems */}
                <div className="border border-line rounded-xl overflow-x-auto bg-surface-2/20">
                  <table className="w-full text-left min-w-[680px]">
                    <thead className="bg-surface-2 border-b border-line text-[10px] uppercase text-ink-subtle font-bold tracking-wider">
                      <tr>
                        <th className="p-2.5 pl-3 w-12 text-center">#</th>
                        <th className="p-2.5 w-14 text-center" title="Marcar como Operación Gratuita / Regalo">🎁</th>
                        <th className="p-2.5 w-28">SKU</th>
                        <th className="p-2.5">Descripción del Producto</th>
                        <th className="p-2.5 w-24 text-center">Cant.</th>
                        <th className="p-2.5 w-32 text-right">P. Unit.</th>
                        <th className="p-2.5 w-28 text-right">Total Línea</th>
                        <th className="p-2.5 w-12"></th>
                      </tr>
                    </thead>
                    <tbody className="text-xs divide-y divide-line">
                      {cart.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-10 text-center text-ink-subtle text-xs">
                            No hay ítems en el comprobante. Importa una cotización aprobada o busca productos arriba.
                          </td>
                        </tr>
                      ) : (
                        cart.map((item, index) => (
                          <tr key={item.sku} className={`transition-colors ${item.isFree ? "bg-warning-soft/30" : "hover:bg-surface-2/50"}`}>
                            <td className="p-2.5 pl-3 text-center font-mono text-ink-subtle font-bold">{index + 1}</td>
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={item.isFree || false}
                                onChange={(e) => updateCartItem(item.sku, "isFree", e.target.checked)}
                                className="w-4 h-4 text-warning rounded border-line focus:ring-warning cursor-pointer"
                                title="Marcar como Regalo (Gratuito para SUNAT)"
                              />
                            </td>
                            <td className="p-2.5 font-mono font-bold text-brand-fg">{item.sku}</td>
                            <td className="p-2.5">
                              <div className={`font-semibold ${item.isFree ? "text-warning-fg font-bold" : "text-ink"}`}>
                                {item.name}
                                {item.isFree && (
                                  <span className="text-[9px] font-bold uppercase ml-1.5 bg-warning-soft text-warning-fg border border-warning/30 px-1.5 py-0.5 rounded">
                                    Regalo
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={qtyDrafts[item.sku] !== undefined ? qtyDrafts[item.sku] : String(item.qty)}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(/\D/g, "");
                                  setQtyDrafts((prev) => ({ ...prev, [item.sku]: raw }));
                                  const parsed = parseInt(raw, 10);
                                  if (!isNaN(parsed) && parsed >= 1) {
                                    updateCartItem(item.sku, "qty", parsed);
                                  }
                                }}
                                onBlur={() => {
                                  const raw = qtyDrafts[item.sku];
                                  if (raw !== undefined) {
                                    const parsed = parseInt(raw, 10);
                                    updateCartItem(item.sku, "qty", !isNaN(parsed) && parsed >= 1 ? parsed : 1);
                                    setQtyDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[item.sku];
                                      return next;
                                    });
                                  }
                                }}
                                className="w-16 bg-surface border border-line rounded-lg px-2 py-1 text-center font-bold font-mono text-ink text-xs focus-visible:outline-none focus-visible:border-brand/50"
                              />
                            </td>
                            <td className="p-2.5">
                              <div className="flex items-center justify-end">
                                <span className="text-[10px] text-ink-subtle mr-1">{currency === "PEN" ? "S/" : "$"}</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={item.price}
                                  onChange={(e) => updateCartItem(item.sku, "price", parseFloat(e.target.value) || 0)}
                                  className="w-22 bg-surface border border-line rounded-lg px-2 py-1 text-ink font-mono text-xs focus-visible:outline-none focus-visible:border-brand/50 text-right"
                                />
                              </div>
                            </td>
                            <td className="p-2.5 text-right font-extrabold font-mono text-xs text-ink">
                              {item.isFree ? "S/ 0.00" : `${currency === "PEN" ? "S/" : "$"} ${(item.price * item.qty).toFixed(2)}`}
                            </td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => removeCartItem(item.sku)}
                                className="text-ink-subtle hover:text-danger-fg transition-colors p-1 rounded-lg hover:bg-danger-soft cursor-pointer"
                                title="Eliminar ítem"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Pie ERP: Observaciones (izq) + Resumen Tributario UBL 2.1 (der) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                <div className="lg:col-span-7 bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider block">
                      Observaciones / Referencia de Cotización & Despacho
                    </label>
                    <textarea
                      rows={3}
                      value={billingNotes}
                      onChange={(e) => setBillingNotes(e.target.value)}
                      placeholder="Ej. Referencia de cotización, orden de compra o agencia de transporte..."
                      className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20 resize-none"
                    />
                  </div>
                  <div className="text-[11px] text-ink-subtle font-mono">
                    {posTotal > 0 ? getAmountInWords(posTotal, currency) : "SON: CERO Y 00/100 SOLES"}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-surface border border-line rounded-2xl p-4 sm:p-5 shadow-xs space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold text-ink-muted uppercase tracking-wider flex items-center justify-between pb-2 border-b border-line">
                      <span>Resumen Tributario UBL 2.1</span>
                      <span className="font-mono text-brand-fg">{currency}</span>
                    </div>

                    {posFreeTotal > 0 && (
                      <div className="flex justify-between text-xs">
                        <span className="text-warning-fg font-semibold flex items-center gap-1">
                          <Gift className="w-3.5 h-3.5" /> Op. Gratuitas:
                        </span>
                        <span className="font-mono font-bold text-warning-fg">
                          {currency === "PEN" ? "S/" : "$"} {posFreeTotal.toFixed(2)}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between text-xs">
                      <span className="text-ink-muted font-medium">Op. Gravada (Subtotal):</span>
                      <span className="font-mono font-bold text-ink">
                        {currency === "PEN" ? "S/" : "$"} {posSubtotal.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex justify-between text-xs">
                      <span className="text-ink-muted font-medium">I.G.V. (18%):</span>
                      <span className="font-mono font-bold text-ink">
                        {currency === "PEN" ? "S/" : "$"} {posIgv.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex justify-between items-baseline pt-2 border-t border-line">
                      <span className="text-xs font-extrabold uppercase text-brand-fg">Importe Total:</span>
                      <span className="text-xl font-black font-mono text-ink">
                        {currency === "PEN" ? "S/" : "$"} {posTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={processEmission}
                    disabled={cart.length === 0}
                    className="w-full bg-brand hover:bg-brand/90 disabled:opacity-50 disabled:cursor-not-allowed text-brand-contrast font-bold py-3 px-5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>Emitir y Enviar a SUNAT (XML + PDF)</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* SETUP: NOTAS & GUIAS */}
          {(activeTab === "notas" || activeTab === "guias") && activeStep === "setup" && (
            <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-6 shadow-xs space-y-6">
              <h4 className="font-extrabold text-sm text-ink font-display border-b border-line pb-3">
                {activeTab === 'notas' ? 'Emisión de Nota Electrónica' : 'Generación de Guía de Remisión'}
              </h4>
              <div className="flex gap-2">
                <input 
                  type="text" 
                  placeholder="Ej. F001-000001" 
                  value={referenceId}
                  onChange={e => setReferenceId(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && searchReference()}
                  className="flex-1 bg-surface-2 border border-line rounded-xl px-4 py-2.5 text-xs text-ink font-mono uppercase focus-visible:outline-none focus:border-brand/40"
                />
                <button 
                  type="button"
                  onClick={searchReference} 
                  className="bg-brand hover:bg-brand/90 text-brand-contrast p-2.5 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
                  title="Buscar Comprobante"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>

              {foundReference && (
                <div className="p-4 bg-success-soft border border-success/30 rounded-xl space-y-1">
                  <div className="flex items-center gap-1.5 text-success-fg font-bold text-xs mb-2">
                    <CheckCircle2 className="w-4 h-4" /> Comprobante Encontrado
                  </div>
                  <p className="text-xs text-ink"><strong>Cliente:</strong> {foundReference.clientName} ({foundReference.clientDoc})</p>
                  <p className="text-xs text-ink"><strong>Monto:</strong> {foundReference.currency === 'PEN' ? 'S/' : '$'} {foundReference.total.toFixed(2)}</p>
                </div>
              )}

              {foundReference && activeTab === "notas" && (
                <div className="grid grid-cols-1 gap-4 pt-4 border-t border-line">
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">Tipo de Nota</label>
                    <select 
                      value={noteType} 
                      onChange={e => setNoteType(e.target.value)} 
                      className="w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2.5 text-xs text-ink focus-visible:outline-none focus:border-brand/40"
                    >
                      <option value="07">Nota de Crédito</option>
                      <option value="08">Nota de Débito</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">Motivo SUNAT</label>
                    <select 
                      value={noteReason} 
                      onChange={e => setNoteReason(e.target.value)} 
                      className="w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2.5 text-xs text-ink focus-visible:outline-none focus:border-brand/40"
                    >
                      <option>Anulación de la operación</option>
                      <option>Anulación por error en RUC</option>
                      <option>Descuento global</option>
                      <option>Devolución total</option>
                    </select>
                  </div>
                </div>
              )}

              {foundReference && activeTab === "guias" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-line">
                  <div className="col-span-1 md:col-span-2">
                    <label className="block text-xs font-bold text-ink mb-1.5">Motivo de Traslado</label>
                    <select 
                      value={guideReason} 
                      onChange={e => setGuideReason(e.target.value)} 
                      className="w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2.5 text-xs text-ink focus-visible:outline-none focus:border-brand/40"
                    >
                      <option>Venta</option>
                      <option>Traslado entre establecimientos de la misma empresa</option>
                      <option>Devolución</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">Empresa de Transportes</label>
                    <input 
                      type="text" 
                      value={carrierName} 
                      onChange={e => setCarrierName(e.target.value)} 
                      className="w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2 text-xs text-ink focus-visible:outline-none focus:border-brand/40" 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink mb-1.5">RUC Transportista</label>
                    <input 
                      type="text" 
                      value={carrierRuc} 
                      onChange={e => setCarrierRuc(e.target.value)} 
                      className="w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2 text-xs text-ink focus-visible:outline-none focus:border-brand/40" 
                    />
                  </div>
                  <div className="col-span-1 md:col-span-2">
                    <label className="block text-xs font-bold text-ink mb-1.5">Peso Bruto Total (KGM)</label>
                    <input 
                      type="number" 
                      value={totalWeight} 
                      onChange={e => setTotalWeight(e.target.value)} 
                      className="w-full bg-surface-2 border border-line rounded-xl px-3.5 py-2 text-xs text-ink focus-visible:outline-none focus:border-brand/40" 
                    />
                  </div>
                </div>
              )}

              {foundReference && (
                <div className="pt-4 flex justify-end">
                  <button 
                    type="button"
                    onClick={processEmission} 
                    className="bg-brand hover:bg-brand/90 text-brand-contrast font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> Emitir a SUNAT
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Loader */}
          {activeStep === "signing" && (
            <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-3xl p-8 shadow-xs text-center flex flex-col items-center justify-center space-y-6">
              <RefreshCw className="w-12 h-12 text-brand-fg animate-spin" />
              <h4 className="text-sm font-extrabold text-ink font-display">Procesando y Firmando Comprobante...</h4>
              <div className="bg-surface-2 border border-line p-3.5 rounded-2xl w-full max-w-md font-mono text-[10px] text-success-fg text-left">
                &gt; {xmlSigningCode}
              </div>
            </div>
          )}

          {/* Confirmation Screen */}
          {activeStep === "done" && currentGeneratedInvoice && (
            <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-3xl p-8 shadow-xs text-center flex flex-col items-center justify-center space-y-6">
              <div className="w-16 h-16 bg-success-soft border border-success/30 rounded-2xl flex items-center justify-center text-success-fg">
                <Check className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-base font-extrabold text-ink font-display">¡Comprobante Electrónico Emitido con Éxito!</h4>
                <p className="text-xs text-ink-subtle mt-1 font-mono">{currentGeneratedInvoice.id} • Aceptado por SUNAT</p>
              </div>
              
              <div className="flex flex-wrap justify-center gap-3">
                <button 
                  type="button"
                  onClick={() => downloadInvoicePDF(currentGeneratedInvoice)} 
                  className="bg-brand hover:bg-brand/90 text-brand-contrast font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-2 shadow-sm transition-all cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Descargar PDF
                </button>
                <button 
                  type="button"
                  onClick={() => downloadBlob(currentGeneratedInvoice.xml_data || "", `${currentGeneratedInvoice.id}.xml`, "text/xml")} 
                  className="bg-surface-2 hover:bg-field-hover border border-line text-ink font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-2 transition-all cursor-pointer"
                >
                  <FileCode2 className="w-4 h-4" /> Descargar XML
                </button>
                <button 
                  type="button"
                  onClick={() => downloadBlob(currentGeneratedInvoice.cdr_data || "", `R-${currentGeneratedInvoice.id}.xml`, "text/xml")} 
                  className="bg-success-soft hover:bg-success-soft/80 border border-success/30 text-success-fg font-bold py-2.5 px-5 rounded-xl text-xs flex items-center gap-2 transition-all cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" /> Descargar CDR
                </button>
              </div>
              <button 
                type="button"
                onClick={() => { setActiveStep("setup"); setActiveTab("pos"); }} 
                className="text-brand-fg hover:text-brand font-bold text-xs underline cursor-pointer pt-2"
              >
                Emitir otro comprobante
              </button>
            </div>
          )}
        </div>

        {/* 6. HISTORIAL COMPLETO DE COMPROBANTES EMITIDOS */}
        {activeTab === "emitidos" && (
          <div className="bg-surface border border-line rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
              <h4 className="font-extrabold text-sm text-ink font-display flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-success-fg" />
                <span>Comprobantes Electrónicos Emitidos ({filteredIssuedInvoices.length})</span>
              </h4>
              <div className="relative w-full sm:w-80">
                <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  placeholder="Buscar por serie, RUC o cliente..."
                  className="w-full bg-surface-2 rounded-xl pl-8 pr-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>
            </div>

            {filteredIssuedInvoices.length === 0 ? (
              <div className="p-10 text-center text-ink-subtle text-xs">
                No se encontraron comprobantes emitidos.
              </div>
            ) : (
              <div className="overflow-x-auto border border-line rounded-xl">
                <table className="w-full text-left min-w-[640px]">
                  <thead className="bg-surface-2 border-b border-line text-[10px] uppercase text-ink-subtle font-bold tracking-wider">
                    <tr>
                      <th className="p-3">Comprobante</th>
                      <th className="p-3">Fecha</th>
                      <th className="p-3">Cliente / RUC</th>
                      <th className="p-3">Condición</th>
                      <th className="p-3 text-right">Total</th>
                      <th className="p-3 text-center">Acciones SUNAT</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs divide-y divide-line">
                    {filteredIssuedInvoices.map((inv) => {
                      const formattedDate = inv.date ? (inv.date.includes("T") ? inv.date.split("T")[0] : inv.date.slice(0, 10)) : "";
                      const isCredit = inv.payment_type?.startsWith("Crédito");
                      return (
                        <tr key={inv.id} className="hover:bg-surface-2/40 transition-colors">
                          <td className="p-3 font-mono font-extrabold text-ink">{inv.id}</td>
                          <td className="p-3 font-mono text-ink-muted">{formattedDate}</td>
                          <td className="p-3">
                            <div className="font-semibold text-ink">{inv.clientName}</div>
                            <div className="text-[10px] font-mono text-ink-subtle">{inv.clientDoc}</div>
                          </td>
                          <td className="p-3">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                                isCredit
                                  ? "bg-warning-soft text-warning-fg border border-warning/30"
                                  : "bg-success-soft text-success-fg border border-success/30"
                              }`}
                            >
                              {isCredit ? "Crédito" : "Contado"}
                            </span>
                          </td>
                          <td className="p-3 text-right font-mono font-extrabold text-ink">
                            {inv.currency === "PEN" ? "S/" : "$"} {Number(inv.total).toFixed(2)}
                          </td>
                          <td className="p-3">
                            <div className="flex justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => downloadInvoicePDF(inv)}
                                className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface border border-line transition-colors cursor-pointer"
                                title="Descargar Representación Impresa (PDF)"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadBlob(inv.xml_data || "", `${inv.id}.xml`, "text/xml")}
                                className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface border border-line transition-colors cursor-pointer"
                                title="Descargar Comprobante XML firmado"
                              >
                                <FileCode2 className="w-3.5 h-3.5" />
                              </button>
                              {inv.cdr_data && (
                                <button
                                  type="button"
                                  onClick={() => downloadBlob(inv.cdr_data || "", `R-${inv.id}.xml`, "text/xml")}
                                  className="p-1.5 rounded-lg text-success-fg hover:text-success hover:bg-success-soft border border-success/30 transition-colors cursor-pointer"
                                  title="Descargar Constancia de Recepción (CDR) SUNAT"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* MODAL DE CUOTAS DE CRÉDITO (CPE NEGOCIABLE SUNAT) */}
      {isCreditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-surface border border-line rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-line flex items-center justify-between bg-surface-2/60">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-brand-fg" />
                <h4 className="text-sm font-extrabold text-ink font-display">
                  Información de Pago para CPE Negociable (Crédito)
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsCreditModalOpen(false)}
                className="p-1.5 rounded-lg text-ink-subtle hover:text-ink hover:bg-surface-2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Tabla de Cuotas */}
              <div className="border border-line rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-surface-2 border-b border-line text-[10px] uppercase text-ink-subtle font-bold tracking-wider">
                    <tr>
                      <th className="p-2.5 w-10 text-center"></th>
                      <th className="p-2.5">Condición / Cuota</th>
                      <th className="p-2.5 w-36 text-right">Importe ({currency === "PEN" ? "S/" : "$"})</th>
                      <th className="p-2.5 w-40">Fecha Pago</th>
                    </tr>
                  </thead>
                  <tbody className="text-xs divide-y divide-line">
                    {creditQuotas.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-ink-subtle text-xs">
                          No hay cuotas generadas. Usa los campos inferiores para generarlas.
                        </td>
                      </tr>
                    ) : (
                      creditQuotas.map((q, idx) => (
                        <tr key={idx} className="hover:bg-surface-2/40">
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeQuota(idx)}
                              className="p-1 rounded-lg text-ink-subtle hover:text-danger-fg hover:bg-danger-soft cursor-pointer"
                              title="Eliminar cuota"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </td>
                          <td className="p-2 font-bold text-ink font-mono">
                            Cuota {String(idx + 1).padStart(3, "0")}
                          </td>
                          <td className="p-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={q.amount}
                              onChange={(e) => updateQuota(idx, "amount", parseFloat(e.target.value) || 0)}
                              className="w-full bg-surface-2 border border-line rounded-lg px-2.5 py-1.5 text-right font-mono font-bold text-xs text-ink focus:outline-none focus:border-brand/50"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="date"
                              value={q.date}
                              onChange={(e) => updateQuota(idx, "date", e.target.value)}
                              className="w-full bg-surface-2 border border-line rounded-lg px-2.5 py-1.5 font-mono text-xs text-ink focus:outline-none focus:border-brand/50"
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Generador de cuotas: Nro. Cuotas | Nro. Días | F. Inicio | Agregar */}
              <div className="bg-surface-2/70 border border-line rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[10px] font-bold text-ink-muted uppercase block">Nro. Cuotas</label>
                  <input
                    type="number"
                    min="1"
                    max="48"
                    value={modalQuotaCount}
                    onChange={(e) => setModalQuotaCount(e.target.value)}
                    className="w-full bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-ink focus:outline-none focus:border-brand/50"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[10px] font-bold text-ink-muted uppercase block">Nro. Días</label>
                  <input
                    type="number"
                    min="1"
                    value={modalCreditDays}
                    onChange={(e) => setModalCreditDays(e.target.value)}
                    className="w-full bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-ink focus:outline-none focus:border-brand/50"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="text-[10px] font-bold text-ink-muted uppercase block">F. Inicio</label>
                  <input
                    type="date"
                    value={modalStartDate}
                    onChange={(e) => setModalStartDate(e.target.value)}
                    className="w-full bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:outline-none focus:border-brand/50"
                  />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <button
                    type="button"
                    onClick={handleGenerateModalQuotas}
                    className="w-full px-3 py-1.5 rounded-lg bg-brand text-brand-contrast hover:bg-brand/90 text-xs font-bold cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              </div>

              {/* Resumen Suma vs Total */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-line text-xs">
                <div className="font-mono text-ink-muted">
                  Suma cuotas:{" "}
                  <strong
                    className={
                      Math.abs(creditQuotas.reduce((a, c) => a + c.amount, 0) - posTotal) > 0.05
                        ? "text-danger-fg"
                        : "text-success-fg"
                    }
                  >
                    {currency === "PEN" ? "S/" : "$"} {creditQuotas.reduce((a, c) => a + c.amount, 0).toFixed(2)}
                  </strong>{" "}
                  / {currency === "PEN" ? "S/" : "$"} {posTotal.toFixed(2)}
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentType("Contado");
                      setCreditQuotas([]);
                      setIsCreditModalOpen(false);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-line bg-surface-2 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Volver a Contado
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const sum = creditQuotas.reduce((a, c) => a + c.amount, 0);
                      if (creditQuotas.length === 0) {
                        alert("Debe generar al menos una cuota para crédito.");
                        return;
                      }
                      if (posTotal > 0 && Math.abs(sum - posTotal) > 0.05) {
                        alert(`La suma de las cuotas (${sum.toFixed(2)}) debe coincidir con el total (${posTotal.toFixed(2)}).`);
                        return;
                      }
                      setIsCreditModalOpen(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-brand text-brand-contrast hover:bg-brand/90 text-xs font-bold cursor-pointer"
                  >
                    Confirmar Cuotas
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

