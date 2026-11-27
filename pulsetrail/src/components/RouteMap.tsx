import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { hasFix } from "../lib/geo";
import { zoneOf, type Zone } from "../lib/metrics";
import type { LatLon, TrackPoint } from "../lib/types";

interface Props {
  points?: TrackPoint[];
  /** Colour the main line by HR zone instead of the accent colour. */
  zones?: Zone[];
  /** Keep the latest point centred (live recording). */
  follow?: boolean;
  className?: string;
  /** Index of a point to mark (chart scrubbing). */
  highlight?: number;
  /** [start, end] indices of `points` to draw on top in a contrasting colour (segment efforts). */
  highlightRange?: [number, number];
  /** A planned route or segment drawn under the track. */
  overlay?: LatLon[];
  overlayColor?: string;
  /** Many tracks drawn faintly on top of each other (personal heatmap). */
  tracks?: LatLon[][];
  /** Route builder: waypoints with numbered markers, and click handler. */
  waypoints?: LatLon[];
  onMapClick?: (p: LatLon) => void;
}

const ACCENT = "#fc5200";

/** Leaflet map with OpenStreetMap tiles; layers are redrawn when their inputs change. */
export function RouteMap({ points = [], zones, follow, className = "map", highlight, highlightRange, overlay, overlayColor = "#2563eb", tracks, waypoints, onMapClick }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const layer = useRef<L.LayerGroup>();
  const marker = useRef<L.CircleMarker>();
  const fitted = useRef(false);
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, preferCanvas: true }).setView([37.77, -122.47], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => clickRef.current?.({ lat: e.latlng.lat, lon: e.latlng.lng }));
    map.current = m;
    return () => {
      m.remove();
      map.current = undefined;
      fitted.current = false;
    };
  }, []);

  useEffect(() => {
    const m = map.current, lg = layer.current;
    if (!m || !lg) return;
    lg.clearLayers();
    const all: [number, number][] = [];

    if (tracks?.length) {
      for (const t of tracks) {
        const ll = t.map((p) => [p.lat, p.lon] as [number, number]);
        L.polyline(ll, { color: ACCENT, weight: 3, opacity: 0.18 }).addTo(lg);
        all.push(...ll);
      }
    }

    if (overlay?.length) {
      const ll = overlay.map((p) => [p.lat, p.lon] as [number, number]);
      L.polyline(ll, { color: "#ffffff", weight: 9, opacity: 0.7 }).addTo(lg);
      L.polyline(ll, { color: overlayColor, weight: 5, opacity: 0.75, dashArray: waypoints ? undefined : "8 8" }).addTo(lg);
      all.push(...ll);
    }

    const fixes = points.filter(hasFix);
    if (fixes.length) {
      const latlngs = fixes.map((p) => [p.lat, p.lon] as [number, number]);
      if (zones) {
        let run: [number, number][] = [latlngs[0]];
        let cur = fixes[0].hr ? zoneOf(fixes[0].hr, zones) : 0;
        const flush = () => run.length > 1 && L.polyline(run, { color: cur ? zones[cur - 1].color : "#888", weight: 5, opacity: 0.95 }).addTo(lg);
        for (let i = 1; i < fixes.length; i++) {
          const z = fixes[i].hr ? zoneOf(fixes[i].hr!, zones) : 0;
          run.push(latlngs[i]);
          if (z !== cur) { flush(); run = [latlngs[i]]; cur = z; }
        }
        flush();
      } else {
        L.polyline(latlngs, { color: "#ffffff", weight: 8, opacity: 0.8 }).addTo(lg);
        L.polyline(latlngs, { color: ACCENT, weight: 4 }).addTo(lg);
      }
      if (highlightRange) {
        const seg = points.slice(highlightRange[0], highlightRange[1] + 1).filter(hasFix).map((p) => [p.lat, p.lon] as [number, number]);
        if (seg.length > 1) {
          L.polyline(seg, { color: "#111827", weight: 9, opacity: 0.85 }).addTo(lg);
          L.polyline(seg, { color: "#facc15", weight: 5 }).addTo(lg);
        }
      }
      L.circleMarker(latlngs[0], { radius: 6, color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 }).addTo(lg);
      const last = latlngs[latlngs.length - 1];
      L.circleMarker(last, { radius: follow ? 8 : 6, color: "#fff", weight: 2, fillColor: follow ? "#2563eb" : "#dc2626", fillOpacity: 1 }).addTo(lg);
      all.push(...latlngs);
      if (follow) m.setView(last, Math.max(m.getZoom(), 16), { animate: true });
    }

    waypoints?.forEach((w, i) => {
      L.marker([w.lat, w.lon], {
        icon: L.divIcon({ className: "wp", html: `<span>${i + 1}</span>`, iconSize: [24, 24], iconAnchor: [12, 12] }),
      }).addTo(lg);
    });

    if (!follow && !fitted.current && all.length > 1) {
      m.fitBounds(L.latLngBounds(all), { padding: [24, 24] });
      fitted.current = true;
    }
  }, [points, zones, follow, highlightRange, overlay, overlayColor, tracks, waypoints]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    marker.current?.remove();
    const p = highlight !== undefined ? points[highlight] : undefined;
    if (p && hasFix(p)) marker.current = L.circleMarker([p.lat, p.lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#242428", fillOpacity: 1 }).addTo(m);
  }, [highlight, points]);

  return <div ref={el} className={className} role="region" aria-label="Map" />;
}
