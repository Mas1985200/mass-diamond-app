import { useEffect, useRef } from "react";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";

setWorkerUrl(workerUrl);

export interface MapCanvasProps {
  readonly lat: number;
  readonly lon: number;
  readonly zoom?: number;
  readonly interactive?: boolean;
  readonly className?: string;
  readonly label?: string;
}

const MAP_STYLE = "https://tiles.openfreemap.org/styles/dark";

export default function MapCanvas({
  lat,
  lon,
  zoom = 15,
  interactive = true,
  className = "",
  label,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const map = new MapLibreMap({
      container,
      style: MAP_STYLE,
      center: [lon, lat],
      zoom,
      minZoom: 2,
      maxZoom: 19,
      attributionControl: true,
      dragPan: interactive,
      scrollZoom: interactive,
      doubleClickZoom: interactive,
      touchZoomRotate: interactive,
      boxZoom: interactive,
      keyboard: interactive,
      cooperativeGestures: !interactive,
    });

    const marker = new Marker({ color: "#39ff88" })
      .setLngLat([lon, lat])
      .addTo(map);

    if (interactive) {
      map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    }

    const resize = (): void => map.resize();
    const observer = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(resize)
      : null;
    observer?.observe(container);
    map.once("load", resize);

    return () => {
      observer?.disconnect();
      marker.remove();
      map.remove();
    };
  }, [lat, lon, zoom, interactive]);

  return (
    <div
      ref={containerRef}
      role={label ? "img" : undefined}
      aria-label={label}
      className={`relative h-full min-h-0 w-full overflow-hidden ${className}`}
    />
  );
}
