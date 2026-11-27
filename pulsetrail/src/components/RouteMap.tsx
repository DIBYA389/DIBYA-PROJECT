import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { hasFix } from "../lib/geo";
import { zoneOf, type Zone } from "../lib/metrics";
import type { TrackPoint } from "../lib/types";

interface Props {
  points: TrackPoint[];
  /** Colour the line by HR zone instead of the accent colour. */
  zones?: Zone[];
  follow?: boolean;
  className?: string;
  highlight?: number; // index of a point to mark (chart scrubbing)
}

/** Leaflet map with OpenStreetMap tiles. Incrementally redraws for live recording. */
export function RouteMap({ points, zones, follow, className = "map", highlight }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>();
  const layer = useRef<L.LayerGroup>();
  const marker = useRef<L.CircleMarker>();
  const fitted = useRef(false);

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([37.77, -122.45], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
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
    const fixes = points.filter(hasFix);
    if (!fixes.length) return;
    const latlngs = fixes.map((p) => [p.lat, p.lon] as [number, number]);

    if (zones) {
      // Segment the polyline into runs of the same zone.
      let run: [number, number][] = [latlngs[0]];
      let cur = fixes[0].hr ? zoneOf(fixes[0].hr, zones) : 0;
      const flush = () => run.length > 1 && L.polyline(run, { color: cur ? zones[cur - 1].color : "#888", weight: 5, opacity: 0.95 }).addTo(lg);
      for (let i = 1; i < fixes.length; i++) {
        const z = fixes[i].hr ? zoneOf(fixes[i].hr!, zones) : 0;
        run.push(latlngs[i]);
        if (z !== cur) {
          flush();
          run = [latlngs[i]];
          cur = z;
        }
      }
      flush();
    } else {
      L.polyline(latlngs, { color: "#ffffff", weight: 8, opacity: 0.8 }).addTo(lg);
      L.polyline(latlngs, { color: "#fc5200", weight: 4 }).addTo(lg);
    }
    L.circleMarker(latlngs[0], { radius: 6, color: "#fff", weight: 2, fillColor: "#1f9d55", fillOpacity: 1 }).addTo(lg);
    const last = latlngs[latlngs.length - 1];
    L.circleMarker(last, { radius: follow ? 8 : 6, color: "#fff", weight: 2, fillColor: follow ? "#2563eb" : "#dc2626", fillOpacity: 1 }).addTo(lg);

    if (follow) m.setView(last, Math.max(m.getZoom(), 16), { animate: true });
    else if (!fitted.current) {
      m.fitBounds(L.latLngBounds(latlngs), { padding: [24, 24] });
      fitted.current = true;
    }
  }, [points, zones, follow]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    marker.current?.remove();
    const p = highlight !== undefined ? points[highlight] : undefined;
    if (p && hasFix(p)) marker.current = L.circleMarker([p.lat, p.lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#242428", fillOpacity: 1 }).addTo(m);
  }, [highlight, points]);

  return <div ref={el} className={className} />;
}
