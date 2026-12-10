import React, { useState, useEffect, useRef } from "react";
import {
  Navigation,
  MapPin,
  Filter,
  Radio,
  RefreshCw,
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

export function RealTimeTelemetry(_props: RealTimeTelemetryProps) {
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

  const [selectedAdvisor, setSelectedAdvisor] = useState<string>("all");
  const [liveLocations, setLiveLocations] = useState<LiveLocation[]>([]);

  // Leaflet Map Refs (solo para Admin / Finanzas / Gerencia)
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const liveAdvisors = Array.from(new Set(liveLocations.map((l) => l.advisor).filter(Boolean)));
  const visibleLiveLocations =
    selectedAdvisor === "all"
      ? liveLocations
      : liveLocations.filter((l) => l.advisor.toLowerCase() === selectedAdvisor.toLowerCase());

  // Consultar ubicaciones actuales en vivo del servidor (solo roles autorizados)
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

  // Inicialización y actualización del mapa Leaflet con OpenStreetMap (100% Open Source, sin API Key)
  useEffect(() => {
    if (!canViewFleet || !mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const defaultLat = visibleLiveLocations.length > 0 ? visibleLiveLocations[0].lat : -12.046374;
      const defaultLng = visibleLiveLocations.length > 0 ? visibleLiveLocations[0].lng : -77.042793;

      const map = L.map(mapContainerRef.current, {
        center: [defaultLat, defaultLng],
        zoom: 13,
        zoomControl: true
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
      }).addTo(map);

      markersLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;
    const markersGroup = markersLayerRef.current;
    if (markersGroup) markersGroup.clearLayers();

    const livePoints: [number, number][] = [];

    // Mostrar únicamente la ubicación actual en vivo de cada vendedor activo
    visibleLiveLocations.forEach((live) => {
      if (live.lat && live.lng) {
        livePoints.push([live.lat, live.lng]);

        const firstName = (live.advisor || "Vendedor").split(" ")[0];
        const liveIcon = L.divIcon({
          className: "live-radar-marker",
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
            <div style="background:#065F46;color:#fff;padding:2px 7px;border-radius:9999px;font-size:10px;font-weight:800;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.28);border:1.5px solid #fff;margin-bottom:3px;font-family:sans-serif;">${firstName}</div>
            <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
              <div style="position:absolute;inset:0;background-color:#10B981;opacity:0.35;border-radius:50%;animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>
              <div style="position:relative;width:28px;height:28px;background-color:#059669;color:#fff;border:2.5px solid #fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 4px 14px rgba(16,185,129,0.55);font-weight:bold;">📍</div>
            </div>
          </div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });

        const liveMarker = L.marker([live.lat, live.lng], { icon: liveIcon });
        liveMarker.bindPopup(
          `<div style="font-family:sans-serif;padding:3px;">
            <span style="background:#10B981;color:#fff;padding:2px 6px;border-radius:4px;font-size:9px;font-weight:bold;">UBICACIÓN ACTUAL</span>
            <h4 style="margin:5px 0 3px;font-size:13px;font-weight:bold;">${live.advisor}</h4>
            <div style="font-size:11px;color:#444;">📌 ${live.lat}, ${live.lng}</div>
            <div style="font-size:11px;color:#555;">⚡ Velocidad: ${live.speed || 0} km/h • 🎯 ±${live.accuracy || 5}m</div>
            <div style="font-size:10px;color:#888;margin-top:2px;">🕒 Última actualización: ${live.updatedAt}</div>
          </div>`
        );
        markersGroup?.addLayer(liveMarker);
      }
    });

    if (livePoints.length > 0) {
      map.fitBounds(livePoints, { padding: [60, 60], maxZoom: 16 });
    }
  }, [canViewFleet, visibleLiveLocations]);

  const handleFocusLiveAdvisor = (live: LiveLocation) => {
    if (mapInstanceRef.current && live.lat && live.lng) {
      mapInstanceRef.current.flyTo([live.lat, live.lng], 17, { duration: 0.8 });
    }
  };

  // =========================================================================
  // VISTA PARA VENDEDORES (Solo compartir su ubicación actual en tiempo real)
  // =========================================================================
  if (!canViewFleet) {
    return (
      <div className="space-y-6 text-left max-w-2xl mx-auto">
        <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-extrabold text-base font-display flex items-center gap-2 text-ink">
                <Radio className={`w-5 h-5 ${isLiveGpsActive ? "text-emerald-500 animate-pulse" : "text-brand-fg"}`} />
                Ubicación GPS en Tiempo Real
              </h3>
              <p className="text-xs text-ink-subtle mt-1">
                Activa la transmisión para compartir tu ubicación actual con Administración mientras estás en ruta. Seguirá activa aunque navegues a otros módulos.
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
              <span>{isLiveGpsActive ? "GPS ACTIVO (Pausar)" : "Activar Ubicación en Vivo"}</span>
            </button>
          </div>

          {liveGpsError && (
            <div className="p-3 bg-danger-soft border border-danger/30 text-danger-fg rounded-xl text-xs flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{liveGpsError}</span>
            </div>
          )}

          {isLiveGpsActive ? (
            <div className="p-4 bg-success-soft/40 border border-success/30 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-success-fg">
              <div className="flex items-center gap-2 font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-success animate-ping" />
                {liveGpsCoords ? (
                  <span>Ubicación actual: {liveGpsCoords.lat}, {liveGpsCoords.lng}</span>
                ) : (
                  <span>Obteniendo señal GPS del dispositivo...</span>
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
          ) : (
            <div className="p-4 bg-surface-2/60 border border-line rounded-xl text-xs text-ink-muted">
              La transmisión GPS está pausada. Presiona <strong>&quot;Activar Ubicación en Vivo&quot;</strong> para comenzar a compartir tu ubicación actual.
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VISTA PARA ADMINISTRACIÓN / FINANZAS / GERENCIA (Solo Mapa en Tiempo Real)
  // =========================================================================
  return (
    <div className="space-y-5 text-left">
      {/* Header */}
      <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-extrabold text-base font-display flex items-center gap-2 text-ink">
            <Navigation className="w-5 h-5 text-brand-fg" />
            Ubicación Actual del Equipo en Tiempo Real
          </h3>
          <p className="text-xs text-ink-subtle mt-0.5">
            Visualización en vivo sobre mapa OpenStreetMap (exclusivo para Administración, Finanzas y Gerencia).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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

          <div className="flex items-center gap-2 bg-surface-2 border-none px-3 py-2 rounded-xl text-xs">
            <Filter className="w-3.5 h-3.5 text-ink-subtle" />
            <span className="text-ink-subtle font-semibold">Vendedor:</span>
            <select
              value={selectedAdvisor}
              onChange={(e) => setSelectedAdvisor(e.target.value)}
              className="bg-transparent font-bold text-ink focus-visible:outline-none cursor-pointer"
            >
              <option value="all">Todos ({liveLocations.length})</option>
              {liveAdvisors.map((adv) => (
                <option key={adv} value={adv}>{adv}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={fetchLiveLocations}
            className="px-3 py-2 rounded-xl bg-surface-2 hover:bg-surface-3 border border-line text-xs font-bold text-ink flex items-center gap-1.5 cursor-pointer"
            title="Actualizar posiciones ahora"
          >
            <RefreshCw className="w-3.5 h-3.5 text-brand-fg" />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Asesores Activos en Vivo */}
      <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-success-fg">
            <span className="w-2.5 h-2.5 rounded-full bg-success animate-ping" />
            <span>Dispositivos Activos en Tiempo Real ({visibleLiveLocations.length})</span>
          </div>
          {visibleLiveLocations.length > 0 && (
            <span className="text-[11px] text-ink-subtle font-mono">Clic en un vendedor para centrar en el mapa</span>
          )}
        </div>

        {visibleLiveLocations.length === 0 ? (
          <div className="py-4 text-xs text-ink-subtle">
            Ningún vendedor está transmitiendo su ubicación GPS en este momento.
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {visibleLiveLocations.map((live) => (
              <button
                key={live.advisor}
                type="button"
                onClick={() => handleFocusLiveAdvisor(live)}
                className="flex items-center gap-3 px-3.5 py-2 bg-surface-2/80 hover:bg-brand-soft/30 border border-line hover:border-brand/40 rounded-xl text-left transition-all cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-sm shrink-0">
                  📍
                </div>
                <div className="text-xs">
                  <div className="font-bold text-ink">{live.advisor}</div>
                  <div className="text-[10px] font-mono text-ink-subtle">
                    ⚡ {live.speed || 0} km/h • 🎯 ±{live.accuracy || 5}m • 🕒 {live.updatedAt}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Mapa Cartográfico OpenStreetMap a ancho completo */}
      <div className="bg-surface border border-line shadow-[0_8px_30px_rgba(0,0,0,0.03)] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-extrabold text-sm text-ink font-display flex items-center gap-2">
            <MapPin className="w-4 h-4 text-brand-fg" />
            Mapa en Tiempo Real (OpenStreetMap)
          </h4>
          <span className="text-xs font-mono text-ink-subtle">
            Actualización automática cada 4s
          </span>
        </div>

        <div className="relative w-full h-[520px] rounded-2xl overflow-hidden border border-line shadow-inner z-0">
          <div ref={mapContainerRef} id="leaflet-map-container" className="w-full h-full z-0" />

          <div className="absolute top-3 right-3 z-[1000] bg-white/90 dark:bg-ink/90 backdrop-blur-md border border-line px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-success-fg flex items-center gap-2 shadow-lg">
            <span className="w-2 h-2 rounded-full bg-success animate-ping" />
            <span>EN VIVO: {visibleLiveLocations.length}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
