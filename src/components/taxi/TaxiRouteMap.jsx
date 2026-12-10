import React, { useEffect, useRef, useState } from 'react';
import { LngLatBounds, Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl';
import { CARTO_STYLE_URL, KIGALI_CENTER, SatelliteToggle } from '../../lib/mapStyle';

const pin = ({ emoji, color = '#2b1206', label }) => {
  const el = document.createElement('div');
  el.setAttribute('aria-label', label || '');
  el.title = label || '';
  el.style.cssText = `width:30px;height:30px;border-radius:10px;background:${color};display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 12px rgba(0,0,0,.25);border:2px solid #fff;color:#fff;font-weight:800;`;
  el.textContent = emoji || '';
  return el;
};

/**
 * TAXI map (MapLibre on CARTO, with the satellite switch): driver routes as
 * lines (the highlighted one on top) and pins (start, destination, pickup,
 * drop-off). `onPick({lat, lng})`: a tap on the map, to choose a point.
 *
 * routes: [{ id, coords: [[lng, lat], ...], color?, highlighted? }]
 * points: [{ lat, lng, emoji?, color?, label? }]
 */
export default function TaxiRouteMap({ routes = [], points = [], onPick, className = 'h-80', fitKey = '' }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const first = points[0] || (routes[0]?.coords?.[0] ? { lng: routes[0].coords[0][0], lat: routes[0].coords[0][1] } : KIGALI_CENTER);
    const map = new MapLibreMap({ container: containerRef.current, style: CARTO_STYLE_URL, center: [first.lng, first.lat], zoom: 12, attributionControl: { compact: true } });
    map.addControl(new SatelliteToggle(), 'top-left');
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    let loaded = false;
    map.on('load', () => {
      loaded = true;
      setReady(true);
    });
    map.on('error', () => {
      if (!loaded) setFailed(true);
    });
    map.on('click', (event) => pickRef.current?.({ lat: event.lngLat.lat, lng: event.lngLat.lng }));
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Routes: one line layer each, redrawn when they change.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.__taxiLayers || []).forEach((layerId) => {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(layerId)) map.removeSource(layerId);
    });
    const ordered = [...routes].sort((a, b) => Number(Boolean(a.highlighted)) - Number(Boolean(b.highlighted)));
    map.__taxiLayers = ordered.filter((r) => (r.coords || []).length >= 2).map((route, index) => {
      const layerId = `taxi-route-${index}`;
      map.addSource(layerId, { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: route.coords } } });
      map.addLayer({
        id: layerId,
        type: 'line',
        source: layerId,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': route.color || (route.highlighted ? '#b5652b' : '#8a7a6e'), 'line-width': route.highlighted ? 6 : 3, 'line-opacity': route.highlighted ? 0.95 : 0.55 },
      });
      return layerId;
    });
  }, [routes, ready]);

  // Pins, and framing everything once per fitKey.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => new Marker({ element: pin(p) }).setLngLat([p.lng, p.lat]).addTo(map));
    const bounds = new LngLatBounds();
    points.forEach((p) => Number.isFinite(p.lat) && bounds.extend([p.lng, p.lat]));
    routes.forEach((r) => (r.highlighted || routes.length === 1) && (r.coords || []).forEach((c) => bounds.extend(c)));
    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, ready, fitKey]);

  return (
    <div className={`relative overflow-hidden rounded-3xl border border-stone-200 bg-stone-100 ${className}`}>
      <div ref={containerRef} className="absolute inset-0" />
      {failed && <p className="absolute inset-0 flex items-center justify-center text-sm text-stone-500">The map could not load.</p>}
    </div>
  );
}
