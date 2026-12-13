import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ChevronDown,
  ChevronUp,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import type {
  AESARadarParams,
  EOIRCameraParams,
  MapLayerType,
  MapPlacementTarget,
  RFJammerParams,
  RFSensorParams,
  SensorFusionParams,
  SimulationTelemetry,
  StationCoords,
  SubsystemId,
} from '../types/cuas';
import { CARDINAL_DIRECTION_META, azimuthToXZ, metersOffsetToLatLng } from '../utils/physics';

interface LeafletMiniMapProps {
  coords: StationCoords;
  mapLayer: MapLayerType;
  subsystem: SubsystemId;
  rfSensor: RFSensorParams;
  aesaRadar: AESARadarParams;
  eoIr: EOIRCameraParams;
  rfJammer: RFJammerParams;
  sensorFusion: SensorFusionParams;
  telemetry: SimulationTelemetry | null;
  uavPinned: boolean;
  onSelectCoords: (coords: StationCoords) => void;
  onPlaceUAV: (coords: StationCoords) => void;
  onPlacePilot: (coords: StationCoords) => void;
  onResumeUAVOrbit: () => void;
  onChangeMapLayer: (layer: MapLayerType) => void;
}

const TILE_CONFIG: Record<MapLayerType, { url: string; attribution: string; label: string }> = {
  dark: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri Dark Gray',
    label: 'Tối',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery',
    label: 'Vệ tinh',
  },
  street: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Street Map',
    label: 'Đường phố',
  },
};

function buildSectorPolygonPoints(
  originLat: number,
  originLng: number,
  radiusM: number,
  centerAzDeg: number,
  spanDeg: number
): L.LatLngExpression[] {
  const pts: L.LatLngExpression[] = [[originLat, originLng]];
  const steps = 28;
  const startAz = centerAzDeg - spanDeg / 2;
  for (let i = 0; i <= steps; i++) {
    const az = startAz + (spanDeg * i) / steps;
    const xz = azimuthToXZ(az, radiusM);
    pts.push(metersOffsetToLatLng(originLat, originLng, xz.x, xz.z));
  }
  pts.push([originLat, originLng]);
  return pts;
}

export const LeafletMiniMap: React.FC<LeafletMiniMapProps> = ({
  coords,
  mapLayer,
  subsystem,
  rfSensor,
  aesaRadar,
  eoIr,
  rfJammer,
  sensorFusion,
  telemetry,
  uavPinned,
  onSelectCoords,
  onPlaceUAV,
  onPlacePilot,
  onResumeUAVOrbit,
  onChangeMapLayer,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const stationMarkerRef = useRef<L.CircleMarker | null>(null);
  const coverageCircleRef = useRef<L.Circle | null>(null);
  const sectorPolyRef = useRef<L.Polygon | null>(null);
  const uavMarkerRef = useRef<L.CircleMarker | null>(null);
  const pilotMarkerRef = useRef<L.CircleMarker | null>(null);
  const pilotLinkPolyRef = useRef<L.Polyline | null>(null);
  const remoteIdLineRef = useRef<L.Polyline | null>(null);
  const spoofPushPolyRef = useRef<L.Polyline | null>(null);
  const safeZoneMarkerRef = useRef<L.CircleMarker | null>(null);
  const swarmMarkersRef = useRef<L.CircleMarker[]>([]);

  const DEFAULT_WIDTH = 356;
  const DEFAULT_MAP_HEIGHT = 188;
  const MIN_WIDTH = 356;
  const MIN_MAP_HEIGHT = 160;

  const [collapsed, setCollapsed] = useState(false);
  const [placementTarget, setPlacementTarget] = useState<MapPlacementTarget>('station');
  const [panelWidth, setPanelWidth] = useState<number>(DEFAULT_WIDTH);
  const [mapHeight, setMapHeight] = useState<number>(DEFAULT_MAP_HEIGHT);
  const [isResizing, setIsResizing] = useState<boolean>(false);

  const dragStateRef = useRef<{
    axis: 'top' | 'right' | 'corner';
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);
  const prevSizeBeforeExpandRef = useRef<{ w: number; h: number } | null>(null);

  const placementTargetRef = useRef<MapPlacementTarget>(placementTarget);
  const onSelectCoordsRef = useRef(onSelectCoords);
  const onPlaceUAVRef = useRef(onPlaceUAV);
  const onPlacePilotRef = useRef(onPlacePilot);

  const isExpanded = panelWidth > 460 || mapHeight > 300;

  const getMaxDimensions = useCallback(() => {
    const maxW = Math.max(MIN_WIDTH + 60, window.innerWidth - 360);
    const maxH = Math.max(MIN_MAP_HEIGHT + 80, window.innerHeight - 178);
    return { maxW, maxH };
  }, []);

  const handleToggleExpand = useCallback(() => {
    if (collapsed) {
      setCollapsed(false);
    }
    if (isExpanded) {
      const prev = prevSizeBeforeExpandRef.current;
      setPanelWidth(prev ? prev.w : DEFAULT_WIDTH);
      setMapHeight(prev ? prev.h : DEFAULT_MAP_HEIGHT);
      prevSizeBeforeExpandRef.current = null;
    } else {
      prevSizeBeforeExpandRef.current = { w: panelWidth, h: mapHeight };
      const { maxW, maxH } = getMaxDimensions();
      setPanelWidth(Math.min(maxW, 660));
      setMapHeight(Math.min(maxH, 440));
    }
  }, [collapsed, isExpanded, panelWidth, mapHeight, getMaxDimensions]);

  const startResize = useCallback(
    (axis: 'top' | 'right' | 'corner', ev: React.PointerEvent<HTMLDivElement>) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.currentTarget.setPointerCapture(ev.pointerId);
      dragStateRef.current = {
        axis,
        startX: ev.clientX,
        startY: ev.clientY,
        startW: panelWidth,
        startH: mapHeight,
      };
      setIsResizing(true);
    },
    [panelWidth, mapHeight]
  );

  const onResizeMove = useCallback(
    (ev: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      ev.preventDefault();
      const { maxW, maxH } = getMaxDimensions();
      if (drag.axis === 'right' || drag.axis === 'corner') {
        const nextW = Math.round(
          Math.max(MIN_WIDTH, Math.min(maxW, drag.startW + (ev.clientX - drag.startX)))
        );
        setPanelWidth(nextW);
      }
      if (drag.axis === 'top' || drag.axis === 'corner') {
        const nextH = Math.round(
          Math.max(MIN_MAP_HEIGHT, Math.min(maxH, drag.startH - (ev.clientY - drag.startY)))
        );
        setMapHeight(nextH);
      }
    },
    [getMaxDimensions]
  );

  const endResize = useCallback((ev: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current) return;
    if (ev.currentTarget.hasPointerCapture(ev.pointerId)) {
      ev.currentTarget.releasePointerCapture(ev.pointerId);
    }
    dragStateRef.current = null;
    setIsResizing(false);
    window.requestAnimationFrame(() => mapRef.current?.invalidateSize({ animate: false }));
  }, []);

  useEffect(() => {
    placementTargetRef.current = placementTarget;
  }, [placementTarget]);

  useEffect(() => {
    onSelectCoordsRef.current = onSelectCoords;
  }, [onSelectCoords]);

  useEffect(() => {
    onPlaceUAVRef.current = onPlaceUAV;
  }, [onPlaceUAV]);

  useEffect(() => {
    onPlacePilotRef.current = onPlacePilot;
  }, [onPlacePilot]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [coords.lat, coords.lng],
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const tile = L.tileLayer(TILE_CONFIG[mapLayer].url, {
      attribution: TILE_CONFIG[mapLayer].attribution,
      maxZoom: 18,
    }).addTo(map);
    tileLayerRef.current = tile;

    const circle = L.circle([coords.lat, coords.lng], {
      radius: 800,
      color: '#22d3ee',
      weight: 1.5,
      fillColor: '#06b6d4',
      fillOpacity: 0.14,
    }).addTo(map);
    coverageCircleRef.current = circle;

    const sectorPoly = L.polygon([], {
      color: '#22d3ee',
      weight: 1.5,
      fillColor: '#06b6d4',
      fillOpacity: 0.22,
    }).addTo(map);
    sectorPolyRef.current = sectorPoly;

    const station = L.circleMarker([coords.lat, coords.lng], {
      radius: 5.5,
      color: '#f8fafc',
      weight: 2,
      fillColor: '#0ea5e9',
      fillOpacity: 1,
    }).addTo(map);
    stationMarkerRef.current = station;

    const uavMarker = L.circleMarker([coords.lat, coords.lng], {
      radius: 4.5,
      color: '#fef2f2',
      weight: 1.5,
      fillColor: '#ef4444',
      fillOpacity: 1,
    }).addTo(map);
    uavMarkerRef.current = uavMarker;

    const pilotMarker = L.circleMarker([coords.lat, coords.lng], {
      radius: 4.5,
      color: '#ecfdf5',
      weight: 1.5,
      fillColor: '#10b981',
      fillOpacity: 1,
    });
    pilotMarkerRef.current = pilotMarker;

    const pilotLinkPoly = L.polyline([], {
      color: '#34d399',
      weight: 1.4,
      opacity: 0.78,
      dashArray: '4 4',
    });
    pilotLinkPolyRef.current = pilotLinkPoly;

    const remoteIdLine = L.polyline([], {
      color: '#22d3ee',
      weight: 1.2,
      opacity: 0.72,
      dashArray: '2 4',
    });
    remoteIdLineRef.current = remoteIdLine;

    const spoofPushPoly = L.polyline([], {
      color: '#c084fc',
      weight: 2.2,
      opacity: 0.9,
      dashArray: '5 4',
    });
    spoofPushPolyRef.current = spoofPushPoly;

    const safeZoneMarker = L.circleMarker([coords.lat, coords.lng], {
      radius: 6,
      color: '#a7f3d0',
      weight: 2,
      fillColor: '#10b981',
      fillOpacity: 0.45,
      dashArray: '3 3',
    });
    safeZoneMarkerRef.current = safeZoneMarker;

    swarmMarkersRef.current = Array.from({ length: 11 }, () =>
      L.circleMarker([coords.lat, coords.lng], {
        radius: 3.8,
        color: '#fef2f2',
        weight: 1.2,
        fillColor: '#ef4444',
        fillOpacity: 0.95,
      })
    );

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const clickedCoords: StationCoords = {
        lat: Number(ev.latlng.lat.toFixed(5)),
        lng: Number(ev.latlng.lng.toFixed(5)),
      };
      const mode = placementTargetRef.current;
      if (mode === 'uav') {
        onPlaceUAVRef.current(clickedCoords);
      } else if (mode === 'pilot') {
        onPlacePilotRef.current(clickedCoords);
      } else {
        onSelectCoordsRef.current(clickedCoords);
      }
    });

    mapRef.current = map;

    return () => {
      swarmMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-invalidate Leaflet layout when un-collapsed or resized
  useEffect(() => {
    if (!collapsed && mapRef.current) {
      const raf = window.requestAnimationFrame(() =>
        mapRef.current?.invalidateSize({ animate: false })
      );
      const id = window.setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 160);
      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(id);
      };
    }
  }, [collapsed, panelWidth, mapHeight]);

  // Keep Leaflet synchronized if browser viewport resizes
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      mapRef.current?.invalidateSize({ animate: false });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Clamp saved dimensions if browser window shrinks
  useEffect(() => {
    const onWinResize = () => {
      const { maxW, maxH } = getMaxDimensions();
      setPanelWidth((w) => Math.min(w, maxW));
      setMapHeight((h) => Math.min(h, maxH));
    };
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, [getMaxDimensions]);

  // Switch Basemap Tile Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIG[mapLayer];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 18,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [mapLayer]);

  // Synchronize Station Coordinates, Coverage Radius, Sector Wedge, UAV & Pilot Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const radiusM = telemetry?.activeRadiusM ?? 850;
    const accent =
      subsystem === 'rf-sensor'
        ? { stroke: '#22d3ee', fill: '#06b6d4' }
        : subsystem === 'aesa-radar'
          ? { stroke: '#34d399', fill: '#10b981' }
          : subsystem === 'eo-ir'
            ? eoIr.sensorMode === 'eo'
              ? { stroke: '#38bdf8', fill: '#0ea5e9' }
              : { stroke: '#fb923c', fill: '#f97316' }
            : subsystem === 'sensor-fusion'
              ? { stroke: '#38bdf8', fill: '#0284c7' }
              : rfJammer.countermeasureMode === 'gnss_spoofing'
                ? { stroke: '#c084fc', fill: '#a855f7' }
                : rfJammer.countermeasureMode === 'takeover'
                  ? { stroke: '#22d3ee', fill: '#06b6d4' }
                  : { stroke: '#f59e0b', fill: '#ea580c' };

    if (stationMarkerRef.current) {
      stationMarkerRef.current.setLatLng([coords.lat, coords.lng]);
      stationMarkerRef.current.setStyle({ fillColor: accent.stroke });
    }

    // Determine if active subsystem uses directional sector wedge
    let isDirectional = false;
    let sectorCenterAz = 0;
    let sectorSpan = 360;
    let sectorRadiusM = radiusM;
    let sectorStroke = accent.stroke;
    let sectorFill = accent.fill;

    if (subsystem === 'rf-sensor' && rfSensor.antennaType === 'sector') {
      isDirectional = true;
      sectorCenterAz = rfSensor.sectorAzimuthDeg;
      sectorSpan = 90;
    } else if (subsystem === 'aesa-radar' && aesaRadar.arrayConfig === 'single-120') {
      isDirectional = true;
      sectorCenterAz = aesaRadar.arrayAzimuthDeg;
      sectorSpan = aesaRadar.sectorSpanDeg;
    } else if (subsystem === 'aesa-radar' && aesaRadar.arrayConfig === 'rotating-360') {
      isDirectional = true;
      sectorCenterAz = telemetry?.aesaRadar.scanAzimuthDeg ?? 0;
      sectorSpan = 120;
    } else if (subsystem === 'eo-ir') {
      isDirectional = true;
      sectorCenterAz = telemetry?.eoIr.gimbalAzimuthDeg ?? eoIr.manualAzimuthDeg;
      sectorSpan = Math.max(8, telemetry?.eoIr.horizontalFovDeg ?? 20);
    } else if (subsystem === 'sensor-fusion' && sensorFusion.enableEOIR) {
      isDirectional = true;
      sectorCenterAz = telemetry?.sensorFusion.gimbalAzimuthDeg ?? eoIr.manualAzimuthDeg;
      sectorSpan = Math.max(10, telemetry?.eoIr.horizontalFovDeg ?? 18);
      sectorRadiusM = Math.min(radiusM, telemetry?.eoIr.maxIdentificationRangeM ?? radiusM);
      sectorStroke = '#fb923c';
      sectorFill = '#f97316';
    } else if (subsystem === 'rf-jammer' && rfJammer.antennaType === 'directional') {
      isDirectional = true;
      sectorCenterAz = telemetry?.rfJammer.aimAzimuthDeg ?? rfJammer.manualAzimuthDeg;
      sectorSpan = rfJammer.beamwidthDeg;
    }

    if (coverageCircleRef.current) {
      coverageCircleRef.current.setLatLng([coords.lat, coords.lng]);
      coverageCircleRef.current.setRadius(radiusM);
      coverageCircleRef.current.setStyle({
        color: accent.stroke,
        fillColor: accent.fill,
        fillOpacity: isDirectional && subsystem !== 'sensor-fusion' ? 0.04 : 0.12,
        dashArray: isDirectional && subsystem !== 'sensor-fusion' ? '4 4' : undefined,
      });
    }

    if (sectorPolyRef.current) {
      if (isDirectional) {
        const pts = buildSectorPolygonPoints(
          coords.lat,
          coords.lng,
          sectorRadiusM,
          sectorCenterAz,
          sectorSpan
        );
        sectorPolyRef.current.setLatLngs(pts);
        sectorPolyRef.current.setStyle({
          color: sectorStroke,
          fillColor: sectorFill,
          fillOpacity: 0.24,
          opacity: 0.9,
        });
      } else {
        sectorPolyRef.current.setLatLngs([]);
      }
    }

    if (uavMarkerRef.current && telemetry) {
      const uavLL = metersOffsetToLatLng(
        coords.lat,
        coords.lng,
        telemetry.uavRelMeters.x,
        telemetry.uavRelMeters.z
      );
      uavMarkerRef.current.setLatLng(uavLL);
      const leadFs = telemetry.rfJammer.failSafeState;
      let leadFill = '#ef4444';
      let leadStroke = '#fef2f2';

      if (subsystem === 'rf-jammer') {
        if (leadFs === 'TAKEOVER_CONTROL') {
          leadFill = '#22d3ee';
          leadStroke = '#ecfeff';
        } else if (leadFs === 'SPOOFED_REDIRECT' || leadFs === 'SPOOFED_PUSHBACK') {
          leadFill = '#c084fc';
          leadStroke = '#faf5ff';
        } else if (leadFs === 'FORCED_LANDING') {
          leadStroke = '#10b981';
        } else if (leadFs === 'RTH' || leadFs === 'ATTI') {
          leadStroke = '#fbbf24';
        }
      } else if (subsystem === 'rf-sensor') {
        if (telemetry.rfSensor.status === 'RF_SILENT') {
          leadStroke = '#fbbf24';
        } else if (telemetry.rfSensor.status === 'OUT_OF_RANGE') {
          leadStroke = '#cbd5e1';
        }
      } else if (subsystem === 'aesa-radar') {
        if (telemetry.aesaRadar.status === 'NLOS_BLOCKED') {
          leadStroke = '#fbbf24';
        } else if (telemetry.aesaRadar.status === 'OUT_OF_RANGE') {
          leadStroke = '#cbd5e1';
        }
      }

      uavMarkerRef.current.setStyle({
        fillColor: leadFill,
        color: leadStroke,
      });
    }

    if (swarmMarkersRef.current.length > 0) {
      const swarmFollowers =
        telemetry?.swarm.enabled && telemetry.swarm.targets.length > 1
          ? telemetry.swarm.targets.slice(1)
          : [];
      swarmMarkersRef.current.forEach((marker, idx) => {
        const tgt = swarmFollowers[idx];
        if (!tgt) {
          if (map.hasLayer(marker)) {
            map.removeLayer(marker);
          }
          return;
        }
        const ll = metersOffsetToLatLng(
          coords.lat,
          coords.lng,
          tgt.relMeters.x,
          tgt.relMeters.z
        );
        marker.setLatLng(ll);
        let fillColor = '#ef4444';
        let strokeColor = '#fef2f2';

        if (subsystem === 'rf-jammer') {
          if (tgt.failSafeState === 'TAKEOVER_CONTROL') {
            fillColor = '#22d3ee';
            strokeColor = '#ecfeff';
          } else if (
            tgt.failSafeState === 'SPOOFED_REDIRECT' ||
            tgt.failSafeState === 'SPOOFED_PUSHBACK'
          ) {
            fillColor = '#c084fc';
            strokeColor = '#faf5ff';
          } else if (tgt.failSafeState === 'FORCED_LANDING') {
            strokeColor = '#10b981';
          } else if (tgt.failSafeState === 'RTH' || tgt.failSafeState === 'ATTI') {
            strokeColor = '#fbbf24';
          }
        } else if (subsystem === 'aesa-radar') {
          if (tgt.radarChannelState === 'SATURATED_QUEUE') {
            strokeColor = '#fbbf24';
          } else if (tgt.radarChannelState !== 'LOCKED') {
            strokeColor = '#cbd5e1';
          }
        } else if (subsystem === 'rf-sensor') {
          if (tgt.rfStatus === 'RF_SILENT') {
            strokeColor = '#fbbf24';
          } else if (tgt.rfStatus === 'OUT_OF_RANGE') {
            strokeColor = '#cbd5e1';
          }
        }
        marker.setStyle({ fillColor, color: strokeColor });
        if (!map.hasLayer(marker)) {
          marker.addTo(map);
        }
      });
    }

    if (pilotMarkerRef.current) {
      const isAutonomousSilent = rfSensor.uavFlightMode === 'autonomous_silent';
      const anyRidDecoded = telemetry?.swarm.enabled
        ? telemetry.swarm.remoteIdDecodedCount > 0
        : telemetry?.rfSensor.remoteId.status === 'DECODED';
      const showRidPilot =
        !isAutonomousSilent &&
        (subsystem === 'rf-sensor' || (subsystem === 'sensor-fusion' && sensorFusion.enableRF)) &&
        Boolean(anyRidDecoded);
      const showPilot =
        ((!isAutonomousSilent && subsystem === 'rf-jammer') ||
          showRidPilot ||
          placementTarget === 'pilot') &&
        Boolean(telemetry);

      if (showPilot && telemetry) {
        const pilotRel = showRidPilot
          ? telemetry.rfSensor.remoteId.pilotRelMeters
          : telemetry.pilotRelMeters;
        const pilotLL = metersOffsetToLatLng(coords.lat, coords.lng, pilotRel.x, pilotRel.z);
        const uavLL = metersOffsetToLatLng(
          coords.lat,
          coords.lng,
          telemetry.uavRelMeters.x,
          telemetry.uavRelMeters.z
        );
        pilotMarkerRef.current.setLatLng(pilotLL);
        if (!map.hasLayer(pilotMarkerRef.current)) {
          pilotMarkerRef.current.addTo(map);
        }

        if (pilotLinkPolyRef.current) {
          pilotLinkPolyRef.current.setLatLngs([pilotLL, uavLL]);
          if (!map.hasLayer(pilotLinkPolyRef.current)) {
            pilotLinkPolyRef.current.addTo(map);
          }
        }
        if (remoteIdLineRef.current) {
          if (showRidPilot) {
            remoteIdLineRef.current.setLatLngs([[coords.lat, coords.lng], pilotLL]);
            if (!map.hasLayer(remoteIdLineRef.current)) {
              remoteIdLineRef.current.addTo(map);
            }
          } else if (map.hasLayer(remoteIdLineRef.current)) {
            map.removeLayer(remoteIdLineRef.current);
          }
        }
      } else {
        if (map.hasLayer(pilotMarkerRef.current)) {
          map.removeLayer(pilotMarkerRef.current);
        }
        if (pilotLinkPolyRef.current && map.hasLayer(pilotLinkPolyRef.current)) {
          map.removeLayer(pilotLinkPolyRef.current);
        }
        if (remoteIdLineRef.current && map.hasLayer(remoteIdLineRef.current)) {
          map.removeLayer(remoteIdLineRef.current);
        }
      }
    }

    if (spoofPushPolyRef.current) {
      const showPush =
        subsystem === 'rf-jammer' &&
        telemetry?.rfJammer.failSafeState === 'SPOOFED_PUSHBACK';
      if (showPush && telemetry) {
        const dir =
          CARDINAL_DIRECTION_META[rfJammer.spoofPushDirection] ?? CARDINAL_DIRECTION_META.N;
        const uavLL = metersOffsetToLatLng(
          coords.lat,
          coords.lng,
          telemetry.uavRelMeters.x,
          telemetry.uavRelMeters.z
        );
        const destLL = metersOffsetToLatLng(
          coords.lat,
          coords.lng,
          telemetry.uavRelMeters.x + dir.vecX * 360,
          telemetry.uavRelMeters.z + dir.vecZ * 360
        );
        spoofPushPolyRef.current.setLatLngs([uavLL, destLL]);
        if (!map.hasLayer(spoofPushPolyRef.current)) {
          spoofPushPolyRef.current.addTo(map);
        }
      } else if (map.hasLayer(spoofPushPolyRef.current)) {
        map.removeLayer(spoofPushPolyRef.current);
      }
    }

    if (safeZoneMarkerRef.current) {
      const showSafe =
        subsystem === 'rf-jammer' &&
        telemetry &&
        ((rfJammer.countermeasureMode === 'gnss_spoofing' &&
          rfJammer.spoofScenario === 'safe_zone') ||
          (rfJammer.countermeasureMode === 'takeover' &&
            rfJammer.takeoverCommand === 'escort_safe_zone'));
      if (showSafe && telemetry) {
        const szLL = metersOffsetToLatLng(
          coords.lat,
          coords.lng,
          telemetry.rfJammer.safeZoneRelMeters.x,
          telemetry.rfJammer.safeZoneRelMeters.z
        );
        safeZoneMarkerRef.current.setLatLng(szLL);
        if (!map.hasLayer(safeZoneMarkerRef.current)) {
          safeZoneMarkerRef.current.addTo(map);
        }
      } else if (map.hasLayer(safeZoneMarkerRef.current)) {
        map.removeLayer(safeZoneMarkerRef.current);
      }
    }
  }, [coords, subsystem, rfSensor, aesaRadar, eoIr, rfJammer, sensorFusion, telemetry, placementTarget]);

  // Smooth pan when station relocated
  useEffect(() => {
    mapRef.current?.panTo([coords.lat, coords.lng], { animate: true, duration: 0.45 });
  }, [coords.lat, coords.lng]);

  const activeRadiusM = Math.round(telemetry?.activeRadiusM ?? 850);

  return (
    <section
      aria-label="Bản đồ chiến thuật 2D"
      style={{ width: collapsed ? DEFAULT_WIDTH : panelWidth }}
      className={`fixed bottom-3 left-3 ${
        isExpanded || isResizing ? 'z-[25]' : 'z-20'
      } rounded-lg border ${
        isResizing ? 'border-sky-400/80 select-none' : 'border-slate-700/85'
      } bg-slate-900/88 backdrop-blur-md shadow-2xl overflow-hidden`}
    >
      {/* Interactive Edge & Top-Right Corner Resize Handles (when expanded/visible) */}
      {!collapsed && (
        <>
          <div
            role="separator"
            aria-label="Kéo để thay đổi chiều cao bản đồ"
            onPointerDown={(e) => startResize('top', e)}
            onPointerMove={onResizeMove}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            className="absolute top-0 left-0 right-3.5 h-1.5 z-30 cursor-ns-resize hover:bg-sky-400/35 transition-colors"
          />
          <div
            role="separator"
            aria-label="Kéo để thay đổi chiều rộng bản đồ"
            onPointerDown={(e) => startResize('right', e)}
            onPointerMove={onResizeMove}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            className="absolute top-3.5 right-0 bottom-0 w-1.5 z-30 cursor-ew-resize hover:bg-sky-400/35 transition-colors"
          />
          <div
            role="separator"
            aria-label="Kéo góc để phóng to hoặc thu nhỏ bản đồ"
            title="Kéo góc để thay đổi kích thước bản đồ"
            onPointerDown={(e) => startResize('corner', e)}
            onPointerMove={onResizeMove}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            className="absolute top-0 right-0 w-3.5 h-3.5 z-40 cursor-nesw-resize group flex items-start justify-end p-0.5"
          >
            <span className="block w-2 h-2 border-t-2 border-r-2 border-slate-500/80 group-hover:border-sky-400 rounded-tr-[2px] transition-colors" />
          </div>
        </>
      )}

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-700/80 bg-slate-950/60">
        <div className="flex items-center gap-1.5 min-w-0">
          <MapIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wide text-slate-100 truncate">
            Bản đồ 2D
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 pr-1.5">
          {(['dark', 'satellite', 'street'] as MapLayerType[]).map((layer) => (
            <button
              key={layer}
              type="button"
              onClick={() => onChangeMapLayer(layer)}
              className={`px-1.5 py-0.5 text-[10px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mapLayer === layer
                  ? 'bg-sky-500/25 text-sky-300 border border-sky-400/50'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {TILE_CONFIG[layer].label}
            </button>
          ))}
          {!collapsed && (
            <button
              type="button"
              onClick={handleToggleExpand}
              title={isExpanded ? 'Thu về kích thước mặc định' : 'Phóng to bản đồ để chọn vị trí'}
              aria-label={isExpanded ? 'Thu về kích thước mặc định' : 'Phóng to bản đồ'}
              className="ml-0.5 p-1 text-slate-400 hover:text-sky-300 rounded transition-colors shrink-0 cursor-pointer"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Mở rộng bản đồ' : 'Thu gọn bản đồ'}
            className="p-1 text-slate-400 hover:text-slate-100 rounded transition-colors shrink-0 cursor-pointer"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Interactive Leaflet Viewport */}
      <div className={collapsed ? 'hidden' : 'block'}>
        {/* Click-to-Place Target Mode Strip */}
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-slate-800/90 bg-slate-950/75">
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'station', label: 'Đặt Trạm', activeCls: 'bg-sky-500/25 text-sky-300 border-sky-400/50' },
                { id: 'uav', label: 'Đặt UAV', activeCls: 'bg-rose-500/25 text-rose-300 border-rose-400/50' },
                { id: 'pilot', label: 'Đặt Pilot', activeCls: 'bg-emerald-500/25 text-emerald-300 border-emerald-400/50' },
              ] as { id: MapPlacementTarget; label: string; activeCls: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPlacementTarget(item.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                  placementTarget === item.id
                    ? item.activeCls
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {uavPinned && (
            <button
              type="button"
              onClick={onResumeUAVOrbit}
              title="Cho UAV bay lại theo quỹ đạo tròn"
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border border-slate-700 bg-slate-800/80 text-slate-200 hover:text-white hover:border-sky-500/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5 text-sky-400" />
              <span>Quỹ đạo</span>
            </button>
          )}
        </div>

        <div className="relative w-full" style={{ height: mapHeight }}>
          <div ref={mapContainerRef} className="h-full w-full cursor-crosshair" />
          <div className="pointer-events-none absolute top-2 left-2 z-[400] rounded bg-slate-950/85 border border-slate-700/80 px-2 py-0.5 text-[9.5px] text-slate-300 flex items-center gap-1.5">
            <span
              className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                placementTarget === 'uav'
                  ? 'bg-rose-500'
                  : placementTarget === 'pilot'
                    ? 'bg-emerald-400'
                    : 'bg-sky-400'
              }`}
            />
            <span>
              {placementTarget === 'uav'
                ? 'Nhấp bản đồ để đặt vị trí UAV'
                : placementTarget === 'pilot'
                  ? 'Nhấp bản đồ để đặt vị trí Pilot'
                  : 'Nhấp bản đồ để di dời trạm'}
            </span>
          </div>
          {((subsystem === 'rf-sensor' &&
            (telemetry?.swarm.enabled
              ? telemetry.swarm.remoteIdDecodedCount > 0
              : telemetry?.rfSensor.remoteId.status === 'DECODED')) ||
            placementTarget === 'pilot' ||
            subsystem === 'rf-jammer') && (
            <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded bg-slate-950/85 border border-slate-700/80 px-2 py-0.5 text-[9.5px] font-mono flex items-center gap-2.5">
              <span className="flex items-center gap-1 text-rose-300">
                <span className="inline-block w-2 h-2 rounded-full bg-[#ef4444] ring-1 ring-white/80" />
                UAV
              </span>
              <span className="flex items-center gap-1 text-emerald-300">
                <span className="inline-block w-2 h-2 rounded-full bg-[#10b981] ring-1 ring-white/80" />
                PILOT
              </span>
            </div>
          )}
        </div>

        {/* Synchronized Radius & Coordinates Footer */}
        <div className="flex items-center justify-between px-3 py-1.5 border-t border-slate-800 bg-slate-950/70 text-[11px] text-slate-400">
          <span className="font-mono tabular-nums text-slate-300">
            R = <strong className="text-sky-300">{activeRadiusM} m</strong>
          </span>
          <span className="font-mono tabular-nums text-[10px] text-slate-400">
            {coords.lat.toFixed(4)}°N · {coords.lng.toFixed(4)}°E
          </span>
        </div>
      </div>
    </section>
  );
};
