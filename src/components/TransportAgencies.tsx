import React, { useEffect, useState } from "react";
import {
  Truck,
  Search,
  Plus,
  MapPin,
  Star,
  Trash2,
  Phone,
  Building2,
  CheckCircle2,
  Loader2,
  Power,
  AlertCircle,
} from "lucide-react";
import { TransportAgency } from "../types";

export function TransportAgencies() {
  const [agencies, setAgencies] = useState<TransportAgency[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Form nueva agencia
  const [ruc, setRuc] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");
  const [branchName, setBranchName] = useState("Sede Principal");
  const [branchAddress, setBranchAddress] = useState("");
  const [branchDepartment, setBranchDepartment] = useState("");
  const [isSearchingSunat, setIsSearchingSunat] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Nueva sucursal en agencia existente
  const [addingBranchForId, setAddingBranchForId] = useState<string | null>(null);
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchAddress, setNewBranchAddress] = useState("");
  const [newBranchDepartment, setNewBranchDepartment] = useState("");
  const [newBranchDefault, setNewBranchDefault] = useState(false);

  const loadAgencies = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/transport-agencies?includeInactive=1");
      if (res.ok) {
        const data = await res.json();
        setAgencies(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Error cargando agencias:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAgencies();
  }, []);

  const handleLookupSunat = async () => {
    const clean = ruc.replace(/\D/g, "");
    if (clean.length !== 11) {
      setFeedback({ type: "error", message: "Ingrese un RUC válido de 11 dígitos." });
      return;
    }
    setIsSearchingSunat(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/sunat/${clean}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.name) {
          setBusinessName(data.name);
          if (data.address && !branchAddress.trim()) {
            setBranchAddress(data.address);
          }
          setFeedback({ type: "success", message: `RUC validado: ${data.name}` });
        } else {
          setFeedback({ type: "error", message: "No se encontró razón social en SUNAT. Puede ingresarla manualmente." });
        }
      } else {
        setFeedback({ type: "error", message: "No se pudo consultar el RUC en SUNAT." });
      }
    } catch {
      setFeedback({ type: "error", message: "Error de conexión al consultar SUNAT." });
    } finally {
      setIsSearchingSunat(false);
    }
  };

  const handleCreateAgency = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const clean = ruc.replace(/\D/g, "");
    if (clean.length !== 11 || !businessName.trim()) {
      setFeedback({ type: "error", message: "RUC de 11 dígitos y Razón Social son obligatorios." });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/transport-agencies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ruc: clean,
          businessName: businessName.trim(),
          phone: phone.trim(),
          branchName: branchName.trim() || "Sede Principal",
          address: branchAddress.trim(),
          department: branchDepartment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", message: data?.error || "No se pudo registrar la agencia." });
        return;
      }
      setAgencies((prev) => [data, ...prev]);
      setRuc("");
      setBusinessName("");
      setPhone("");
      setBranchName("Sede Principal");
      setBranchAddress("");
      setBranchDepartment("");
      setFeedback({ type: "success", message: `Agencia ${data.businessName} registrada correctamente.` });
    } catch {
      setFeedback({ type: "error", message: "Error de red al guardar la agencia." });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddBranch = async (agencyId: string) => {
    if (!newBranchName.trim() || !newBranchAddress.trim()) {
      setFeedback({ type: "error", message: "Nombre de sucursal y dirección son obligatorios." });
      return;
    }
    try {
      const res = await fetch(`/api/transport-agencies/${agencyId}/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branchName: newBranchName.trim(),
          address: newBranchAddress.trim(),
          department: newBranchDepartment.trim(),
          isDefault: newBranchDefault,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", message: data?.error || "No se pudo agregar la sucursal." });
        return;
      }
      await loadAgencies();
      setAddingBranchForId(null);
      setNewBranchName("");
      setNewBranchAddress("");
      setNewBranchDepartment("");
      setNewBranchDefault(false);
      setFeedback({ type: "success", message: "Sucursal registrada correctamente." });
    } catch {
      setFeedback({ type: "error", message: "Error de red al registrar sucursal." });
    }
  };

  const handleSetDefaultBranch = async (agencyId: string, branchId: string) => {
    try {
      const res = await fetch(`/api/transport-agencies/${agencyId}/branches/${branchId}/default`, {
        method: "PUT",
      });
      if (res.ok) {
        setAgencies((prev) =>
          prev.map((ag) =>
            ag.id === agencyId
              ? {
                  ...ag,
                  branches: ag.branches.map((b) => ({ ...b, isDefault: b.id === branchId })),
                }
              : ag
          )
        );
        setFeedback({ type: "success", message: "Sucursal predeterminada actualizada." });
      }
    } catch {
      setFeedback({ type: "error", message: "No se pudo cambiar la sucursal predeterminada." });
    }
  };

  const handleDeleteBranch = async (agencyId: string, branchId: string) => {
    try {
      const res = await fetch(`/api/transport-agencies/${agencyId}/branches/${branchId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadAgencies();
        setFeedback({ type: "success", message: "Sucursal eliminada." });
      }
    } catch {
      setFeedback({ type: "error", message: "Error al eliminar sucursal." });
    }
  };

  const handleToggleAgencyStatus = async (agency: TransportAgency) => {
    const nextStatus = agency.status === "Activo" ? "Inactivo" : "Activo";
    try {
      const res = await fetch(`/api/transport-agencies/${agency.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        setAgencies((prev) =>
          prev.map((a) => (a.id === agency.id ? { ...a, status: nextStatus } : a))
        );
      }
    } catch {
      setFeedback({ type: "error", message: "No se pudo cambiar el estado de la agencia." });
    }
  };

  const filtered = agencies.filter((ag) => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    return (
      ag.ruc.includes(q) ||
      ag.businessName.toLowerCase().includes(q) ||
      ag.branches.some(
        (b) =>
          b.branchName.toLowerCase().includes(q) ||
          b.address.toLowerCase().includes(q) ||
          (b.department || "").toLowerCase().includes(q)
      )
    );
  });

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
            <Truck className="w-5 h-5 text-brand-fg" />
            <span>Agencias de Transporte & Sucursales</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Gestione transportistas, sus sucursales y defina la dirección predeterminada para las cotizaciones.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-success-soft border-success/30 text-success-fg"
              : "bg-danger-soft border-danger/30 text-danger-fg"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Formulario de Nueva Agencia */}
      <form
        onSubmit={handleCreateAgency}
        className="bg-surface border border-line rounded-2xl p-5 shadow-xs space-y-4"
      >
        <div className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-2">
          <Plus className="w-4 h-4 text-brand-fg" />
          <span>Registrar Nueva Agencia de Transporte</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-semibold uppercase text-ink-muted block">RUC Agencia *</label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={11}
                placeholder="Ej. 20512345678"
                value={ruc}
                onChange={(e) => setRuc(e.target.value.replace(/\D/g, ""))}
                className="flex-1 bg-surface-2 rounded-xl px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              <button
                type="button"
                onClick={handleLookupSunat}
                disabled={isSearchingSunat || ruc.length !== 11}
                className="px-3 py-2 rounded-xl bg-brand/10 text-brand-fg hover:bg-brand/20 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer flex items-center gap-1"
              >
                {isSearchingSunat ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>SUNAT</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-semibold uppercase text-ink-muted block">Razón Social *</label>
            <input
              type="text"
              placeholder="Ej. TRANSPORTES SHALOM S.A.C."
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-semibold uppercase text-ink-muted block">Teléfono Contacto</label>
            <input
              type="text"
              placeholder="Ej. 987654321"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-semibold uppercase text-ink-muted block">Sucursal Inicial (Predet.)</label>
            <input
              type="text"
              placeholder="Ej. Terminal La Victoria"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="md:col-span-6 space-y-1">
            <label className="text-[11px] font-semibold uppercase text-ink-muted block">Dirección de Sucursal</label>
            <input
              type="text"
              placeholder="Av. México 1234, La Victoria, Lima"
              value={branchAddress}
              onChange={(e) => setBranchAddress(e.target.value)}
              className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-semibold uppercase text-ink-muted block">Departamento / Ciudad</label>
            <input
              type="text"
              placeholder="Ej. Lima"
              value={branchDepartment}
              onChange={(e) => setBranchDepartment(e.target.value)}
              className="w-full bg-surface-2 rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl bg-brand text-white hover:bg-brand-hover text-xs font-bold flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>Guardar Agencia</span>
          </button>
        </div>
      </form>

      {/* Buscador y Lista */}
      <div className="bg-surface border border-line rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
            Agencias Registradas ({filtered.length})
          </h3>
          <div className="relative w-full sm:w-80">
            <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por RUC, razón social o sucursal..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-surface-2 rounded-xl pl-8 pr-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="py-10 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Cargando agencias...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-xs text-ink-muted">
            No hay agencias de transporte registradas.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((ag) => (
              <div
                key={ag.id}
                className={`border rounded-2xl p-4 space-y-3 transition-colors ${
                  ag.status === "Activo" ? "border-line bg-surface-2/40" : "border-line/60 bg-surface-2/20 opacity-70"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Building2 className="w-4 h-4 text-brand-fg shrink-0" />
                      <span className="text-sm font-extrabold text-ink">{ag.businessName}</span>
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-surface border border-line text-ink-muted">
                        RUC: {ag.ruc}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          ag.status === "Activo"
                            ? "bg-success-soft text-success-fg"
                            : "bg-danger-soft text-danger-fg"
                        }`}
                      >
                        {ag.status}
                      </span>
                    </div>
                    {ag.phone && (
                      <div className="text-[11px] text-ink-muted flex items-center gap-1 pl-6">
                        <Phone className="w-3 h-3" />
                        <span>{ag.phone}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingBranchForId(addingBranchForId === ag.id ? null : ag.id);
                        setNewBranchName("");
                        setNewBranchAddress("");
                        setNewBranchDepartment("");
                        setNewBranchDefault(false);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-brand/10 text-brand-fg hover:bg-brand/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Sucursal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleAgencyStatus(ag)}
                      title={ag.status === "Activo" ? "Desactivar agencia" : "Activar agencia"}
                      className="p-1.5 rounded-xl border border-line bg-surface hover:bg-surface-2 text-ink-muted cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Form inline para nueva sucursal */}
                {addingBranchForId === ag.id && (
                  <div className="bg-surface border border-brand/30 rounded-xl p-3 space-y-2.5">
                    <div className="text-[11px] font-bold text-brand-fg uppercase">Nueva Sucursal para {ag.businessName}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        placeholder="Nombre sucursal (Ej. Terminal Norte)"
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        className="sm:col-span-4 bg-surface-2 rounded-lg px-2.5 py-1.5 text-xs text-ink focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Dirección completa *"
                        value={newBranchAddress}
                        onChange={(e) => setNewBranchAddress(e.target.value)}
                        className="sm:col-span-5 bg-surface-2 rounded-lg px-2.5 py-1.5 text-xs text-ink focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Ciudad / Depto."
                        value={newBranchDepartment}
                        onChange={(e) => setNewBranchDepartment(e.target.value)}
                        className="sm:col-span-3 bg-surface-2 rounded-lg px-2.5 py-1.5 text-xs text-ink focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-ink-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newBranchDefault}
                          onChange={(e) => setNewBranchDefault(e.target.checked)}
                          className="rounded"
                        />
                        <span>Marcar como sucursal predeterminada</span>
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setAddingBranchForId(null)}
                          className="px-3 py-1 rounded-lg bg-surface-2 text-ink-muted text-xs font-semibold cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddBranch(ag.id)}
                          className="px-3 py-1 rounded-lg bg-brand text-white text-xs font-bold cursor-pointer"
                        >
                          Guardar Sucursal
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Lista de Sucursales */}
                <div className="space-y-1.5 pl-0 sm:pl-6">
                  {ag.branches.length === 0 ? (
                    <div className="text-[11px] text-ink-subtle italic">
                      Sin sucursales registradas. Agrega una sucursal para definir su dirección de entrega.
                    </div>
                  ) : (
                    ag.branches.map((br) => (
                      <div
                        key={br.id}
                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
                          br.isDefault
                            ? "bg-success-soft/40 border-success/30"
                            : "bg-surface border-line"
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <MapPin className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${br.isDefault ? "text-success-fg" : "text-ink-subtle"}`} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-ink">{br.branchName}</span>
                              {br.department && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-2 text-ink-muted font-semibold">
                                  {br.department}
                                </span>
                              )}
                              {br.isDefault && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-success text-white font-bold flex items-center gap-1">
                                  <Star className="w-2.5 h-2.5 fill-current" />
                                  Predeterminada
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">{br.address}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!br.isDefault && (
                            <button
                              type="button"
                              onClick={() => handleSetDefaultBranch(ag.id, br.id)}
                              className="px-2 py-1 rounded-lg bg-surface-2 hover:bg-brand/10 hover:text-brand-fg text-[11px] font-semibold text-ink-muted flex items-center gap-1 cursor-pointer"
                            >
                              <Star className="w-3 h-3" />
                              <span>Predeterminada</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteBranch(ag.id, br.id)}
                            title="Eliminar sucursal"
                            className="p-1.5 rounded-lg hover:bg-danger-soft text-ink-subtle hover:text-danger-fg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
