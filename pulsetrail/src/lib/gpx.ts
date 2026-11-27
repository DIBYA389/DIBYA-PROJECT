import type { Activity, Sport, TrackPoint } from "./types";

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX 1.1 with Garmin TrackPointExtension heart rate — readable by most fitness platforms. */
export function toGpx(a: Activity): string {
  const pts = a.points
    .filter((p) => p.lat !== undefined && p.lon !== undefined)
    .map((p) => {
      const ele = p.ele !== undefined ? `<ele>${p.ele.toFixed(1)}</ele>` : "";
      const hr = p.hr !== undefined ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${p.hr}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>` : "";
      return `<trkpt lat="${p.lat!.toFixed(7)}" lon="${p.lon!.toFixed(7)}">${ele}<time>${new Date(p.t).toISOString()}</time>${hr}</trkpt>`;
    })
    .join("\n      ");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PulseTrail" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <metadata><name>${esc(a.name)}</name><time>${new Date(a.startTime).toISOString()}</time></metadata>
  <trk>
    <name>${esc(a.name)}</name>
    <type>${a.sport}</type>
    <trkseg>
      ${pts}
    </trkseg>
  </trk>
</gpx>`;
}

export function parseGpx(xml: string): { name: string; sport: Sport; points: TrackPoint[] } {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Not a valid GPX file");
  const name = doc.querySelector("trk > name")?.textContent?.trim() || doc.querySelector("metadata > name")?.textContent?.trim() || "Imported activity";
  const type = (doc.querySelector("trk > type")?.textContent ?? "").toLowerCase();
  const sport: Sport = /ride|bik|cycl/.test(type) ? "ride" : /hike/.test(type) ? "hike" : /walk/.test(type) ? "walk" : "run";
  const points: TrackPoint[] = [];
  doc.querySelectorAll("trkpt").forEach((el) => {
    const time = el.getElementsByTagName("time")[0]?.textContent;
    if (!time) return;
    const hrEl = [...el.getElementsByTagName("*")].find((n) => n.localName === "hr");
    const ele = el.getElementsByTagName("ele")[0]?.textContent;
    points.push({
      t: Date.parse(time),
      lat: Number(el.getAttribute("lat")),
      lon: Number(el.getAttribute("lon")),
      ele: ele ? Number(ele) : undefined,
      hr: hrEl?.textContent ? Number(hrEl.textContent) : undefined,
    });
  });
  if (points.length < 2) throw new Error("GPX file has no timed track points");
  return { name, sport, points: points.sort((a, b) => a.t - b.t) };
}

export function download(filename: string, content: string, type = "application/gpx+xml") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
