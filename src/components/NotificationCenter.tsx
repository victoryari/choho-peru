import React, { useState, useMemo } from "react";
import { Bell, X, CheckCircle2, RefreshCw, AlertTriangle, UserCheck } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAppStore, getUserPermissions } from "../store/useAppStore";

export interface SystemNotification {
  id: string;
  title: string;
  message: string;
  type: "success" | "info" | "warning" | "user";
  time: string;
}

export function NotificationCenter() {
  const [isOpen, setIsOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const {
    currentUser,
    rolesList,
    expenses,
    travelBudgets,
    quotes,
    products,
    offlinePendingQuotes
  } = useAppStore();

  const perms = getUserPermissions(currentUser, rolesList);
  const roleLower = (currentUser?.role || "").toLowerCase();
  const isSupervisor =
    roleLower.includes("admin") ||
    roleLower.includes("finanz") ||
    roleLower.includes("contab") ||
    roleLower.includes("geren") ||
    roleLower.includes("supervis") ||
    roleLower.includes("jefe");

  // Notificaciones reales generadas desde la base de datos según el rol del usuario
  const notifications = useMemo(() => {
    const list: SystemNotification[] = [];
    const myName = (currentUser?.name || "").trim().toLowerCase();
    const myEmail = (currentUser?.email || "").trim().toLowerCase();

    // 1. Cola offline pendiente de sincronización
    if (offlinePendingQuotes.length > 0) {
      list.push({
        id: `offline-${offlinePendingQuotes.length}`,
        title: "Cotizaciones Pendientes de Sincronizar",
        message: `Tienes ${offlinePendingQuotes.length} cotización(es) guardadas localmente listas para subir.`,
        type: "warning",
        time: "Ahora"
      });
    }

    // 2. Notificaciones para Vendedores (sus propios viáticos y rendiciones)
    if (!isSupervisor && currentUser) {
      const myExpenses = (expenses || []).filter(
        (e) => (e.advisor || "").trim().toLowerCase() === myName
      );
      myExpenses
        .filter((e) => e.approvalStatus === "Aprobado" || e.approvalStatus === "Observado")
        .slice(0, 5)
        .forEach((e) => {
          list.push({
            id: `exp-${e.id}-${e.approvalStatus}`,
            title: e.approvalStatus === "Aprobado" ? "Viático Aprobado" : "Viático Observado",
            message: `${e.category} (${e.companyName}) por S/ ${Number(e.amount || 0).toFixed(2)} fue ${e.approvalStatus.toLowerCase()}.`,
            type: e.approvalStatus === "Aprobado" ? "success" : "warning",
            time: e.date || "Reciente"
          });
        });

      const myBudgets = (travelBudgets || []).filter(
        (b) =>
          (myEmail && b.sellerEmail?.toLowerCase() === myEmail) ||
          (b.seller || "").trim().toLowerCase() === myName
      );
      myBudgets.forEach((b) => {
        if (!b.dueDate) return;
        const days = Math.ceil(
          (new Date(b.dueDate + "T23:59:59").getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        );
        if (days <= 3) {
          list.push({
            id: `budget-due-${b.id}-${b.dueDate}`,
            title: days < 0 ? "Plazo de Viático Vencido" : "Viático Próximo a Vencer",
            message:
              days < 0
                ? `Tu viático ${b.notes || b.id} venció hace ${Math.abs(days)} día(s).`
                : `Tienes ${days === 0 ? "hasta hoy" : `${days} día(s)`} para sustentar tu viático ${b.notes || b.id}.`,
            type: "warning",
            time: b.dueDate
          });
        }
      });
    }

    // 3. Notificaciones para Administración / Finanzas / Almacén
    if (isSupervisor) {
      if (perms.travelBudgets || perms.expenses) {
        const pendingExp = (expenses || []).filter((e) => e.approvalStatus === "Pendiente");
        if (pendingExp.length > 0) {
          list.push({
            id: `pending-exp-${pendingExp.length}`,
            title: "Viáticos Pendientes de Revisión",
            message: `Hay ${pendingExp.length} comprobante(s) de vendedores esperando aprobación.`,
            type: "info",
            time: "En cola"
          });
        }
      }

      if (perms.billing) {
        const readyToBill = (quotes || []).filter(
          (q) => q && (q.status === "Aceptada" || (q.status as string) === "Aprobada")
        );
        if (readyToBill.length > 0) {
          list.push({
            id: `ready-bill-${readyToBill.length}`,
            title: "Cotizaciones Listas para Facturar",
            message: `${readyToBill.length} cotización(es) aprobadas pendientes de emisión SUNAT.`,
            type: "user",
            time: "Pendiente"
          });
        }
      }

      if (perms.inventory) {
        const lowStockCount = (products || []).filter((p) => p && p.stock > 0 && p.stock < 10).length;
        if (lowStockCount > 0) {
          list.push({
            id: `low-stock-${lowStockCount}`,
            title: "Alerta de Stock Bajo",
            message: `${lowStockCount} producto(s) tienen menos de 10 unidades disponibles en almacén.`,
            type: "warning",
            time: "Inventario"
          });
        }
      }
    }

    return list.filter((n) => !dismissedIds.includes(n.id));
  }, [currentUser, isSupervisor, perms.travelBudgets, perms.expenses, perms.billing, perms.inventory, expenses, travelBudgets, quotes, products, offlinePendingQuotes, dismissedIds]);

  const clearAll = () => {
    setDismissedIds((prev) => [...prev, ...notifications.map((n) => n.id)]);
  };

  const removeOne = (id: string) => {
    setDismissedIds((prev) => [...prev, id]);
  };

  return (
    <div className="relative z-50">
      <button
        type="button"
        id="notification-bell-btn"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Notificaciones ${notifications.length > 0 ? `(${notifications.length} sin leer)` : ""}`}
        aria-expanded={isOpen}
        className="relative p-2 text-ink-muted hover:text-brand-fg rounded-xl hover:bg-field-hover transition-all cursor-pointer"
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {notifications.length > 0 && (
          <>
            <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-brand rounded-full animate-ping" />
            <span className="absolute -top-0.5 -right-0.5 bg-brand text-brand-contrast text-xs font-extrabold px-1.5 rounded-full shadow-xs">
              {notifications.length}
            </span>
          </>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className="absolute right-0 mt-3 w-80 sm:w-96 bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-3xl shadow-2xl p-4 overflow-hidden text-left"
          >
            <div className="flex items-center justify-between pb-3 border-b border-line mb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-brand-fg" />
                <span className="font-extrabold text-sm text-ink font-display">Notificaciones</span>
              </div>
              <div className="flex items-center gap-3">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="text-xs font-semibold text-ink-subtle hover:text-brand-fg transition-colors cursor-pointer"
                  >
                    Limpiar todo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="text-ink-subtle hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[320px] overflow-y-auto space-y-2 pr-1">
              {notifications.length === 0 ? (
                <div className="py-8 text-center text-ink-subtle text-xs">
                  No tienes notificaciones pendientes.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 bg-surface-2/60 hover:bg-surface-2 rounded-2xl border border-line/60 flex items-start gap-3 transition-colors group"
                  >
                    <div className="mt-0.5 shrink-0">
                      {n.type === "success" ? (
                        <CheckCircle2 className="w-4 h-4 text-success-fg" />
                      ) : n.type === "warning" ? (
                        <AlertTriangle className="w-4 h-4 text-warning-fg" />
                      ) : n.type === "user" ? (
                        <UserCheck className="w-4 h-4 text-brand-fg" />
                      ) : (
                        <RefreshCw className="w-4 h-4 text-brand-fg" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink truncate">{n.title}</span>
                        <span className="text-[10px] text-ink-subtle shrink-0">{n.time}</span>
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5 leading-snug">{n.message}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeOne(n.id)}
                      className="text-ink-subtle hover:text-ink opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      aria-label="Descartar notificación"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2.5 mt-2 border-t border-line text-center text-[11px] text-ink-subtle italic">
              Notificaciones en tiempo real basadas en tu operación
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
