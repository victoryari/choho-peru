import React, { useState, useEffect, useRef } from "react";
import {
  Navigation,
  MapPin,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  ShieldCheck,
  Map as MapIcon,
  Filter,
  Layers,
  Radio,
  RefreshCw,
  Crosshair,
  AlertTriangle
} from "lucide-react";
import L from "leaflet";
import { Telemetry } from "../types";
import { useAppStore } from "../store/useAppStore";

interface LiveLocation {
  advisor: string;
  lat: number;
  lng: number;
  speed: number;
  accuracy: number;
  updatedAt: string;
}

interface RealTimeTelemetryProps {
  telemetryList: Telemetry[];
  onAddVisit: (visit: Omit<Telemetry, "id">) => Promise<void>;
  currentUserName: string;
}

async function reverseGeocodeOSM(lat: number, lng: number): Promise<string> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=es`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return "";
    const data: any = await res.json();
    if (data?.address) {
      const a = data.address;
      const road = [a.road, a.house_number].filter(Boolean).join(" ");
      const zone = a.suburb || a.neighbourhood || a.city_district || a.town || a.city || a.village || "";
      const region = a.state || "";
      const formatted = [road, zone, region].filter(Boolean).join(", ");
      if (formatted) return formatted;
    }
    if (data?.display_name) {
      return String(data.display_name).split(",").slice(0, 3).join(",").trim();
    }
  } catch {
    // Fallback silencioso si Nominatim no responde
  }
  return "";
}

export function RealTimeTelemetry({ telemetryList, onAddVisit, currentUserName }: RealTimeTelemetryProps) {
  const {
    currentUser,
    isLiveGpsActive,
    setIsLiveGpsActive,
    liveGpsCoords,
    liveGpsError
  } = useAppStore();

  const roleLower = (currentUser?.role || "").toLowerCase();
  const canViewFleet =
    roleLower.includes("admin") ||
    roleLower.includes("finanz") ||
    roleLower.includes("geren");

  const [newClientName, setNewClientName] = useState("");
  const [newClientTime, setNewClientTime] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [isDetectingAddress, setIsDetectingAddress] = useState(false);
  const [isSubmittingVisit, setIsSubmittingVisit] = useState(false);
  const [selectedAdvisor, setSelectedAdvisor] = useState<string>("all");
  const [activeViewMode, setActiveViewMode] = useState<"map" | "timeline">("map");
  const [selectedPin, setSelectedPin] = useState<Telemetry | null>(null);
  const [success, setSuccess] = useState(false);

  const [liveLocations, setLiveLocations] = useState<LiveLocation[]>([]);

  // Leaflet Map Refs (solo para Admin / Finanzas / Gerencia)
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const safeTelemetry = Array.isArray(telemetryList) ? telemetryList : [];
  const filteredList = selectedAdvisor === "all"
    ? safeTelemetry
    : safeTelemetry.filter((t) => t && (t.advisor || "").toLowerCase().includes((selectedAdvisor || "").toLowerCase()));

  const advisors = Array.from(new Set(safeTelemetry.map((t) => t && t.advisor).filter(Boolean)));

  // Consultar ubicaciones en vivo del servidor (solo roles autorizados)
  const fetchLiveLocations = async () => {
    if (!canViewFleet) return;
    try {
      const res = await fetch("/api/telemetry/live");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setLiveLocations(data);
      }
    } catch (e) {
      console.error("Error fetching live locations:", e);
    }
  };

  useEffect(() => {
    if (!canViewFleet) return;
    fetchLiveLocations();
    const interval = setInterval(fetchLiveLocations, 4000);
    return () => clearInterval(interval);
  }, [canViewFleet]);

  // Inicialización y actualización del mapa Leaflet (OpenStreetMap - 100% Open Source)
  useEffect(() => {
    if (!canViewFleet || activeViewMode !== "map" || !mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const defaultLat = filteredList.length > 0 ? filteredList[0].lat : -12.046374;
      const defaultLng = filteredList.length > 0 ? filteredList[0].lng : -77.042793;

      const map = L.map(mapContainerRef.current, {
        center: [defaultLat, defaultLng],
        zoom: 12,
        zoomControl: true
      });

      L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: "abcd",
        maxZoom: 19
      }).addTo(map);

      markersLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    const markersGroup = markersLayerRef.current;
    if (markersGroup) markersGroup.clearLayers();

    const visitPoints: [number, number][] = [];
    const livePoints: [number, number][] = [];

    // 1. Pines de visitas históricas (Check-ins)
    filteredList.forEach((pin, idx) => {
      if (pin.lat && pin.lng) {
        visitPoints.push([pin.lat, pin.lng]);

        const customIcon = L.divIcon({
          className: "custom-leaflet-marker",
          html: `<div style="background-color:#5A7A68;color:#fff;border:2px solid #fff;border-radius:50%;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;box-shadow:0 4px 10px rgba(90,122,104,0.35);">${idx + 1}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });

        const marker = L.marker([pin.lat, pin.lng], { icon: customIcon });
        marker.bindPopup(
          `<div style="font-family:sans-serif;padding:2px;">
            <strong style="color:#466754;font-size:13px;">${pin.client}</strong><br/>
            <span style="font-size:11px;color:#555;">📍 ${pin.address || "Ubicación GPS"}</span><br/>
            <span style="font-size:10px;color:#888;">👤 Asesor: ${pin.advisor} • ⏰ ${pin.time}</span>
          </div>`
        );
        marker.on("click", () => setSelectedPin(pin));
        markersGroup?.addLayer(marker);
      }
    });

    // 2. Ruta comercial entre visitas
    if (visitPoints.length > 1) {
      const polyline = L.polyline(visitPoints, {
        color: "#5A7A68",
        weight: 3.5,
        dashArray: "8, 6",
        opacity: 0.9
      });
      markersGroup?.addLayer(polyline);
    }

    // 3. Marcadores GPS en TIEMPO REAL de los vendedores activos
    liveLocations.forEach((live) => {
      if (selectedAdvisor !== "all" && live.advisor.toLowerCase() !== selectedAdvisor.toLowerCase()) return;
      if (live.lat && live.lng) {
        livePoints.push([live.lat, live.lng]);

        const liveIcon = L.divIcon({
          className: "live-radar-marker",
          html: `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
            <div style="position:absolute;inset:0;background-color:#10B981;opacity:0.35;border-radius:50%;animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>
            <div style="position:relative;width:30px;height:30px;background-color:#059669;color:#fff;border:2.5px solid #fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 4px 14px rgba(16,185,129,0.55);font-weight:bold;">🚗</div>
          </div>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18]
        });

        const liveMarker = L.marker([live.lat, live.lng], { icon: liveIcon });
        liveMarker.bindPopup(
          `<div style="font-family:sans-serif;padding:2px;">
            <span style="background:#10B981;color:#fff;padding:2px 6px;border-radius:4px;font-size:9px;font-weight:bold;">GPS EN VIVO</span>
            <h4 style="margin:4px 0 2px;font-size:13px;font-weight:bold;">${live.advisor}</h4>
            <span style="font-size:11px;color:#555;">⚡ Velocidad: ${live.speed || 0} km/h</span><br/>
            <span style="font-size:10px;color:#888;">🎯 Precisión: ±${live.accuracy || 5}m • Ping: ${live.updatedAt}</span>
          </div>`
        );
        markersGroup?.addLayer(liveMarker);
      }
    });

    const allBounds = [...livePoints, ...visitPoints];
    if (allBounds.length > 0) {
      map.fitBounds(allBounds, { padding: [50, 50], maxZoom: 15 });
    }
  }, [canViewFleet, activeViewMode, filteredList, liveLocations, selectedAdvisor]);

  const handleFocusLiveAdvisor = (live: LiveLocation) => {
    if (mapInstanceRef.current && live.lat && live.lng) {
      mapInstanceRef.current.flyTo([live.lat, live.lng], 16, { duration: 0.8 });
    }
  };

  // Detectar dirección actual con OpenStreetMap Nominatim (Open Source, sin API key)
  const handleDetectMyAddress = () => {
    if (!navigator.geolocation) {
      alert("Geolocalización no es soportada por este dispositivo.");
      return;
    }
    setIsDetectingAddress(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const resolved = await reverseGeocodeOSM(lat, lng);
        setNewAddress(resolved || `GPS: ${lat}, ${lng}`);
        setIsDetectingAddress(false);
      },
      () => {
        setIsDetectingAddress(false);
        alert("No se pudo obtener la ubicación GPS. Permite el acceso a ubicación en tu navegador.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName.trim()) return;

    if (!navigator.geolocation) {
      alert("Geolocalización no es soportada por este navegador.");
      return;
    }

    setIsSubmittingVisit(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const lat = Number(position.coords.latitude.toFixed(6));
          const lng = Number(position.coords.longitude.toFixed(6));
          let resolvedAddress = newAddress.trim();
          if (!resolvedAddress) {
            resolvedAddress = (await reverseGeocodeOSM(lat, lng)) || `GPS: ${lat}, ${lng}`;
          }

          const payload = {
            advisor: currentUserName,
            client: newClientName.trim(),
            time: newClientTime || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            status: "Visited" as const,
            lat,
            lng,
            address: resolvedAddress
          };

          await onAddVisit(payload);
          setNewClientName("");
          setNewClientTime("");
          setNewAddress("");
          setSuccess(true);
          setTimeout(() => setSuccess(false), 3000);
        } finally {
          setIsSubmittingVisit(false);
        }
      },
      (error) => {
        setIsSubmittingVisit(false);
        console.error("GPS Error:", error);
        alert("Error obteniendo ubicación GPS. Por favor, permite el acceso a la ubicación en tu navegador.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // =========================================================================
  // VISTA PARA VENDEDORES (Solo transmisión GPS en vivo + Check-in sin historial)
  // =========================================================================
  if (!canViewFleet) {
    return (
      <div className="space-y-6 text-left max-w-3xl mx-auto">
        {/* Panel de Transmisión GPS en Tiempo Real */}
        <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-extrabold text-base font-display flex items-center gap-2 text-ink">
                <Radio className={`w-5 h-5 ${isLiveGpsActive ? "text-emerald-500 animate-pulse" : "text-brand-fg"}`} />
                Transmisión GPS de Ruta en Tiempo Real
              </h3>
              <p className="text-xs text-ink-subtle mt-1">
                Activa el rastreo continuo mientras realizas visitas comerciales. Seguirá transmitiendo aunque cambies de módulo en el sistema.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsLiveGpsActive(!isLiveGpsActive)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shrink-0 ${
                isLiveGpsActive
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                  : "bg-brand hover:bg-brand/90 text-brand-contrast shadow-brand/20"
              }`}
            >
              <Radio className={`w-4 h-4 ${isLiveGpsActive ? "animate-ping" : ""}`} />
              <span>{isLiveGpsActive ? "GPS ACTIVO (Pausar)" : "Activar Rastreo GPS"}</span>
            </button>
          </div>

          {liveGpsError && (
            <div className="p-3 bg-danger-soft border border-danger/30 text-danger-fg rounded-xl text-xs flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{liveGpsError}</span>
            </div>
          )}

          {isLiveGpsActive && (
            <div className="p-3.5 bg-success-soft/40 border border-success/30 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-success-fg">
              <div className="flex items-center gap-2 font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-success animate-ping" />
                {liveGpsCoords ? (
                  <span>Transmitiendo: {liveGpsCoords.lat}, {liveGpsCoords.lng}</span>
                ) : (
                  <span>Obteniendo señal satelital GPS...</span>
                )}
              </div>
              {liveGpsCoords && (
                <div className="flex items-center gap-4">
                  <span>⚡ {liveGpsCoords.speed} km/h</span>
                  <span>🎯 ±{liveGpsCoords.accuracy}m</span>
                  <span>🕒 {liveGpsCoords.updatedAt}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Formulario de Registro de Check-in (Sin historial visible para vendedor) */}
        <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 space-y-4">
          <h4 className="font-extrabold text-sm text-ink font-display pb-3 border-b border-line flex items-center gap-2">
            <MapPin className="w-4 h-4 text-brand-fg" />
            Registrar Check-in de Visita en Campo
          </h4>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Cliente / Taller / Punto de Venta</label>
              <input
                type="text"
                placeholder="Ej. Taller Mecánico Oxapampa / Moto Repuestos Lima"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-4 py-2.5 text-xs text-ink focus-visible:outline-none min-h-[40px]"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Dirección / Ubicación Referencial</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Opcional: se detectará automáticamente por GPS al guardar"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="flex-1 bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-4 py-2.5 text-xs text-ink focus-visible:outline-none min-h-[40px]"
                />
                <button
                  type="button"
                  onClick={handleDetectMyAddress}
                  disabled={isDetectingAddress}
                  className="bg-surface-2 hover:bg-surface-3 border border-line text-ink font-semibold px-3 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 min-h-[40px] shrink-0"
                  title="Detectar calle y distrito automáticamente con OpenStreetMap"
                >
                  {isDetectingAddress ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5 text-brand-fg" />}
                  <span>Detectar Dirección</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Hora de Registro (Opcional)</label>
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" />
                <input
                  type="text"
                  placeholder="Automática si se deja vacío"
                  value={newClientTime}
                  onChange={(e) => setNewClientTime(e.target.value)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl pl-9 pr-4 py-2.5 text-xs text-ink focus-visible:outline-none font-mono min-h-[40px]"
                />
              </div>
            </div>

            {success && (
              <div className="p-3 bg-success-soft border border-success/30 text-success-fg rounded-xl flex items-center gap-2 text-xs font-bold">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>¡Check-in registrado y enviado a Supervisión con tus coordenadas GPS!</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmittingVisit}
              className="btn-primary w-full gap-2 min-h-[42px] disabled:opacity-50"
            >
              {isSubmittingVisit ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{isSubmittingVisit ? "Obteniendo GPS y guardando..." : "Registrar Visita (Check-in GPS)"}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA PARA ADMINISTRACIÓN / FINANZAS / GERENCIA (Mapa de Flota + Historial)
  // =========================================================================
  return (
    <div className="space-y-6 text-left">
      {/* Upper header with stats & controls */}
      <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-extrabold text-base font-display flex items-center gap-2 text-ink">
            <Navigation className="w-5 h-5 text-brand-fg" />
            Panel de Telemetría & Rastreo GPS de Flota (OpenStreetMap)
          </h3>
          <p className="text-xs text-ink-subtle mt-1">
            Visualización en tiempo real de vendedores en ruta, velocidad, precisión y check-ins de campo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Live Tracking Toggle Button */}
          <button
            type="button"
            onClick={() => setIsLiveGpsActive(!isLiveGpsActive)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shadow-xs ${
              isLiveGpsActive
                ? "bg-success text-white animate-pulse shadow-success/30"
                : "bg-surface-2 text-ink-muted hover:text-ink border border-line"
            }`}
          >
            <Radio className={`w-4 h-4 ${isLiveGpsActive ? "animate-spin" : ""}`} />
            <span>{isLiveGpsActive ? "TRANSMITIENDO MI GPS" : "Transmitir Mi GPS"}</span>
          </button>

          {/* Advisor selector */}
          <div className="flex items-center gap-2 bg-surface-2 border-none px-3 py-1.5 rounded-xl text-xs">
            <Filter className="w-3.5 h-3.5 text-ink-subtle" />
            <span className="text-ink-subtle font-semibold">Asesor:</span>
            <select
              value={selectedAdvisor}
              onChange={(e) => setSelectedAdvisor(e.target.value)}
              className="bg-transparent font-bold text-ink focus-visible:outline-none cursor-pointer"
            >
              <option value="all">Todos los Asesores</option>
              {advisors.map((adv) => (
                <option key={adv} value={adv}>{adv}</option>
              ))}
            </select>
          </div>

          {/* Mode Switcher */}
          <div className="flex bg-surface-2 dark:bg-surface p-1 rounded-xl border border-line gap-1">
            <button
              type="button"
              onClick={() => setActiveViewMode("map")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeViewMode === "map"
                  ? "bg-brand text-brand-contrast shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Mapa en Vivo</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveViewMode("timeline")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeViewMode === "timeline"
                  ? "bg-brand text-brand-contrast shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Historial / Línea de Tiempo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Flota Activa en Tiempo Real */}
      {liveLocations.length > 0 && (
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-success-fg">
              <span className="w-2.5 h-2.5 rounded-full bg-success animate-ping" />
              <span>Asesores Transmitiendo Ubicación en Vivo ({liveLocations.length})</span>
            </div>
            <span className="text-[11px] text-ink-subtle font-mono">Clic para centrar en mapa</span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {liveLocations.map((live) => (
              <button
                key={live.advisor}
                type="button"
                onClick={() => {
                  setActiveViewMode("map");
                  setTimeout(() => handleFocusLiveAdvisor(live), 100);
                }}
                className="flex items-center gap-3 px-3.5 py-2 bg-surface-2/80 hover:bg-brand-soft/30 border border-line hover:border-brand/40 rounded-xl text-left transition-all cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-sm shrink-0">
                  🚗
                </div>
                <div className="text-xs">
                  <div className="font-bold text-ink">{live.advisor}</div>
                  <div className="text-[10px] font-mono text-ink-subtle">
                    ⚡ {live.speed || 0} km/h • 🎯 ±{live.accuracy || 5}m • {live.updatedAt}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content Area: Interactive Leaflet Map or Timeline */}
        <div className="lg:col-span-2 space-y-4">
          {activeViewMode === "map" ? (
            <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-line">
                <h4 className="font-extrabold text-sm text-ink font-display flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-brand-fg" />
                  Mapa Cartográfico OpenStreetMap — {filteredList.length} Check-ins • {liveLocations.length} En Vivo
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={fetchLiveLocations}
                    aria-label="Actualizar posiciones de la flota"
                    className="p-1.5 rounded-lg bg-surface-2 text-ink-subtle hover:text-brand-fg transition-colors cursor-pointer"
                    title="Actualizar Posiciones"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Leaflet Map Canvas Container */}
              <div className="relative w-full h-[440px] rounded-2xl overflow-hidden border border-line shadow-inner z-0">
                <div ref={mapContainerRef} id="leaflet-map-container" className="w-full h-full z-0" />

                <div className="absolute top-3 right-3 z-[1000] bg-white/90 dark:bg-ink/90 backdrop-blur-md border border-line px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-success-fg flex items-center gap-2 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-success animate-ping" />
                  <span>LIVE: {liveLocations.length} ASESOR(ES)</span>
                </div>
              </div>
            </div>
          ) : (
            /* Timeline View */
            <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 shadow-xs">
              <h4 className="font-extrabold text-sm text-ink font-display pb-3 border-b border-line mb-4">
                Historial & Línea de Tiempo ({filteredList.length} registros)
              </h4>

              {filteredList.length === 0 ? (
                <div className="py-12 text-center text-xs text-ink-subtle">
                  No hay check-ins de campo registrados aún.
                </div>
              ) : (
                <div className="space-y-4 relative pl-4 before:content-[''] before:absolute before:left-6.5 before:top-4 before:bottom-4 before:w-0.5 before:bg-line dark:before:bg-ink">
                  {filteredList.map((node) => (
                    <div key={node.id} className="relative flex items-start gap-4">
                      <div className="relative z-10 mt-1 shrink-0 bg-surface p-1 rounded-full">
                        {node.status === "Visited" ? (
                          <CheckCircle2 className="w-5 h-5 text-success-fg" />
                        ) : (
                          <Circle className="w-5 h-5 text-ink-subtle fill-white dark:fill-ink" />
                        )}
                      </div>

                      <div className="flex-1 bg-surface-2 dark:bg-surface-2/40 border border-line p-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-brand/border transition-all">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-ink">{node.client}</span>
                            <span className="text-micro bg-line/60 dark:bg-surface-2 text-ink-muted px-2 py-0.5 rounded-full font-mono">
                              {node.time}
                            </span>
                          </div>
                          <p className="text-xs text-ink-subtle mt-0.5">
                            📍 {node.address || "Ubicación GPS"}
                          </p>
                          <p className="text-[11px] text-ink-subtle mt-0.5 font-mono">
                            Asesor: <span className="text-brand-fg font-bold">{node.advisor}</span> • {node.lat}, {node.lng}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${node.status === "Visited" ? "bg-success-soft/30 text-success-fg border border-success/30" : "bg-surface-2 text-ink-muted"}`}>
                            {node.status === "Visited" ? "Visitado" : "Pendiente"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Check-in generator panel */}
        <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-5 shadow-xs h-fit">
          <h4 className="font-extrabold text-sm text-ink font-display pb-3 border-b border-line mb-4 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-brand-fg" />
            Registrar Nueva Visita de Campo
          </h4>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Cliente / Punto de Venta</label>
              <input
                type="text"
                placeholder="Ej. Taller Mecánico Trujillo / Moto Repuestos Lima"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-4 py-2 text-xs text-ink focus-visible:outline-none"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Dirección Fiscal / Ubicación</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Opcional: detección GPS automática"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  className="flex-1 bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl px-3.5 py-2 text-xs text-ink focus-visible:outline-none"
                />
                <button
                  type="button"
                  onClick={handleDetectMyAddress}
                  disabled={isDetectingAddress}
                  className="px-2.5 py-2 bg-surface-2 hover:bg-surface-3 border border-line rounded-xl text-xs text-brand-fg cursor-pointer shrink-0"
                  title="Detectar Dirección GPS"
                >
                  {isDetectingAddress ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-ink-muted font-semibold uppercase block">Hora de Registro</label>
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" />
                <input
                  type="text"
                  placeholder="Ej. 16:30"
                  value={newClientTime}
                  onChange={(e) => setNewClientTime(e.target.value)}
                  className="w-full bg-surface-2 border-none focus-visible:ring-2 focus-visible:ring-brand/20 rounded-xl pl-9 pr-4 py-2 text-xs text-ink focus-visible:outline-none font-mono"
                />
              </div>
            </div>

            {success && (
              <div className="p-3 bg-success-soft border border-success/30 text-success-fg rounded-xl flex items-center gap-1.5 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4" />
                <span>Check-in registrado con coordenadas GPS.</span>
              </div>
            )}

            <button type="submit" disabled={isSubmittingVisit} className="btn-primary w-full gap-1.5 disabled:opacity-50">
              {isSubmittingVisit ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{isSubmittingVisit ? "Guardando..." : "Registrar Visita (Check-in GPS)"}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
