// Leaflet setup shared by the evacuation map and the dashboard's local map: basemap, pins,
// route styles, and fire markers styled like the Wildfire Risk map (src/FireMap.tsx).

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { KIND_LABEL, type FireDetection } from "./firms";
import { prefersReducedMotion } from "./theme";

export const FIRE_STYLE: L.CircleMarkerOptions = { radius: 6, color: "#7f1d1d", weight: 1, fillColor: "#dc2626", fillOpacity: 0.85 };
export const PRIMARY_ROUTE: L.PolylineOptions = { color: "#1d6047", weight: 5, opacity: 0.9, lineCap: "round", lineJoin: "round" };
export const BACKUP_ROUTE: L.PolylineOptions = { color: "#2b6693", weight: 5, opacity: 0.9, dashArray: "2 9", lineCap: "round", lineJoin: "round" };
// The route not currently selected is drawn thin and faded so the selected one reads first.
export const INACTIVE_ROUTE: L.PolylineOptions = { weight: 3, opacity: 0.45 };

// Basemap for the evacuation and dashboard maps. OpenStreetMap's standard tiles are free and need no key
// (CARTO's basemaps now return "API key required" tiles). OSM's tile policy asks for
// attribution and light use; a busy production deployment should use a tile provider.
// The tiles are slightly desaturated in CSS (.leaflet-tile-pane) so fires and routes stand out.
export const BASEMAP_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const BASEMAP_OPTIONS: L.TileLayerOptions = {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
};

// Leaflet 1.9 finishes an animated zoom with a timer that map.remove() doesn't cancel, so
// removing a map mid-zoom (e.g. leaving the page right after zooming) throws when the timer
// fires. Maps created here track in-flight zooms, and destroyMap waits for one to finish.
const zooming = new WeakSet<L.Map>();

/** Removes a map created by createMap, after any zoom animation in progress (~0.25 s). */
export function destroyMap(map: L.Map, beforeRemove?: () => void) {
  const destroy = () => { beforeRemove?.(); map.remove(); };
  if (zooming.has(map)) map.once("zoomend", destroy);
  else destroy();
}

/**
 * A Leaflet map with the app's basemap and OpenStreetMap/NASA attribution. These maps draw
 * only a few shapes, so they use Leaflet's default SVG renderer: its canvas renderer can run a
 * queued redraw after the map is destroyed when a map is created and torn down in quick
 * succession (as React StrictMode does), which throws. The Wildfire Risk map, which can draw
 * thousands of detections, keeps canvas.
 */
export function createMap(container: HTMLElement, options: L.MapOptions = {}) {
  const map = L.map(container, { minZoom: 5, ...options });
  L.tileLayer(BASEMAP_URL, BASEMAP_OPTIONS).addTo(map);
  map.on("zoomanim", () => zooming.add(map)).on("zoomend", () => zooming.delete(map));
  map.attributionControl.addAttribution('Fires: <a href="https://firms2.modaps.eosdis.nasa.gov/usfs/">NASA FIRMS</a>');
  return map;
}

// Pin markers built from HTML (L.divIcon) instead of Leaflet's default image icons, whose
// image paths break under bundlers. The letter keeps them readable without relying on color.
function pin(kind: "home" | "destination", letter: string, label: string) {
  return L.divIcon({ className: "", html: `<div class="map-pin-icon map-pin-${kind}" aria-label="${label}"><span>${letter}</span></div>`, iconSize: [30, 38], iconAnchor: [15, 36], tooltipAnchor: [0, -32] });
}
export const homeIcon = pin("home", "H", "Home");
export const destinationIcon = pin("destination", "D", "Destination");

/** Move the view smoothly, or at once when the person prefers less motion. */
export function flyToBounds(map: L.Map, bounds: L.LatLngBounds, options: L.FitBoundsOptions, first: boolean) {
  // The first view is set directly so an emergency map never opens mid-flight.
  if (first || prefersReducedMotion()) map.fitBounds(bounds, options);
  else map.flyToBounds(bounds, { ...options, duration: 0.9 });
}

/** Draw a route from its start once. The line itself is on the map right away underneath. */
export function drawRoute(line: L.Polyline) {
  const path = line.getElement() as SVGPathElement | undefined;
  if (!path || !path.animate || line.options.dashArray || prefersReducedMotion()) return;
  const length = path.getTotalLength();
  path.animate([{ strokeDasharray: `${length} ${length}`, strokeDashoffset: length }, { strokeDasharray: `${length} ${length}`, strokeDashoffset: 0 }], { duration: 1100, easing: "cubic-bezier(.4,0,.2,1)" });
}

/** A pulsing ring to set off a fire marker; decorative, so it ignores clicks. */
export const firePulse = (size: number) => L.divIcon({ className: "fire-pulse", iconSize: [size, size] });
/** Pulse only this many, so a day with thousands of detections stays smooth. */
export const MAX_PULSES = 40;

/** One red circle per satellite detection, with a short hover label. */
export function addFires(layer: L.LayerGroup, fires: FireDetection[]) {
  fires.slice(0, MAX_PULSES).forEach((f) => L.marker([f.latitude, f.longitude], { icon: firePulse(26), interactive: false, keyboard: false }).addTo(layer));
  for (const f of fires) {
    const where = f.nearest ? ` · ${f.nearest.miles} mi ${f.nearest.direction} of ${escapeHtml(f.nearest.name)}` : "";
    const note = f.note ? `<br>${escapeHtml(f.note)}` : "";
    L.circleMarker([f.latitude, f.longitude], FIRE_STYLE).bindTooltip(`Satellite fire detection${where}${note}`, { direction: "top", offset: [0, -6] }).addTo(layer);
  }
}

/** Heat that's most likely not a threat (planned burns, contained fires, industrial heat): small
 *  gray dots without pulses, drawn under the fires. */
export const HEAT_STYLE: L.CircleMarkerOptions = { radius: 4, color: "#57534e", weight: 1, fillColor: "#a8a29e", fillOpacity: 0.85 };
export function addHeat(layer: L.LayerGroup, heat: FireDetection[]) {
  for (const f of heat) {
    const label = f.kind ? KIND_LABEL[f.kind] : "Heat source";
    L.circleMarker([f.latitude, f.longitude], HEAT_STYLE).bindTooltip(`${label}${f.note ? `<br>${escapeHtml(f.note)}` : ""}`, { direction: "top", offset: [0, -6] }).addTo(layer);
  }
}

/** Leaflet tooltips render HTML; place labels come from search results, so escape them. */
export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
