import { setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * CARTO Voyager vector basemap rendered with MapLibre GL. The key is optional
 * (free tier works without one); set `VITE_CARTO_API_KEY` for a CARTO plan.
 */
export const CARTO_API_KEY = import.meta.env.VITE_CARTO_API_KEY || '';
export const CARTO_STYLE_URL = `https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json${
  CARTO_API_KEY ? `?key=${encodeURIComponent(CARTO_API_KEY)}` : ''
}`;

// MapLibre resolves its worker relative to its own bundle, which Vite's
// pre-bundling breaks; point it at the worker file Vite serves/emits instead.
setWorkerUrl(maplibreWorkerUrl);

/** Kigali city centre: where maps start when there is no position yet. */
export const KIGALI_CENTER = { lat: -1.9441, lng: 30.0619 };

/**
 * Satellite photos (Esri World Imagery), shown under the map's street names
 * and pins. Turned on and off with SatelliteToggle, a map button.
 */
export const SATELLITE_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SAT_SOURCE = 'kl-satellite';
const SAT_LAYER = 'kl-satellite-layer';

function showSatellite(map, on) {
  if (on) {
    if (!map.getSource(SAT_SOURCE)) {
      map.addSource(SAT_SOURCE, { type: 'raster', tiles: [SATELLITE_TILES], tileSize: 256, maxzoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' });
    }
    if (!map.getLayer(SAT_LAYER)) {
      // Above the base map's ground, water and building shapes, under its roads and names
      // (a "hybrid" view); shapes the app draws itself stay on top.
      const layers = map.getStyle().layers;
      const lastShape = layers.reduce((last, layer, index) => (['background', 'fill', 'fill-extrusion'].includes(layer.type) && !layer.id.startsWith('kitchen-focus') && !layer.id.startsWith('kl-') ? index : last), -1);
      const before = layers.slice(lastShape + 1).find((layer) => layer.id !== SAT_LAYER)?.id;
      map.addLayer({ id: SAT_LAYER, type: 'raster', source: SAT_SOURCE }, before);
    }
  } else if (map.getLayer(SAT_LAYER)) {
    map.removeLayer(SAT_LAYER);
  }
}

/** A map button that switches between the street map and satellite photos. */
export class SatelliteToggle {
  onAdd(map) {
    this.map = map;
    this.on = false;
    this.container = document.createElement('div');
    this.container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const button = document.createElement('button');
    button.type = 'button';
    button.style.width = 'auto';
    button.style.padding = '0 10px';
    button.style.fontSize = '12px';
    button.style.fontWeight = '700';
    const label = () => {
      button.textContent = this.on ? 'Map' : 'Satellite';
      button.title = this.on ? 'Show the street map' : 'Show satellite photos';
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', String(this.on));
    };
    label();
    button.addEventListener('click', () => {
      this.on = !this.on;
      const apply = () => showSatellite(map, this.on);
      // isStyleLoaded() is false while tiles are still coming in; only wait when the style itself isn't there yet.
      try {
        apply();
      } catch {
        map.once('styledata', apply);
      }
      label();
    });
    this.container.appendChild(button);
    return this.container;
  }

  onRemove() {
    this.container?.remove();
    this.map = undefined;
  }
}
