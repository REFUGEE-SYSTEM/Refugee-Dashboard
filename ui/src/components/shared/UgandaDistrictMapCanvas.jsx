import React, { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import { withBodyTooltip } from "../../utils/tooltipConfig.js";

export const MAP_NO_RECORDS_COLOR = "#EDF4F6";
export const UGANDA_MAP_NAME = "uganda-districts";
export const UGANDA_MAP_WITH_WATER_NAME = "uganda-districts-water";

let registeredUganda = false;
let registeredUgandaWithWater = false;
let cachedRawGeojson = null;
let cachedBboxes = {};

function collectCoords(coords, acc) {
  if (!Array.isArray(coords) || !coords.length) return;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") {
    acc.minX = Math.min(acc.minX, coords[0]);
    acc.maxX = Math.max(acc.maxX, coords[0]);
    acc.minY = Math.min(acc.minY, coords[1]);
    acc.maxY = Math.max(acc.maxY, coords[1]);
    return;
  }
  for (const child of coords) {
    collectCoords(child, acc);
  }
}

function buildFeatureBboxes(geojson, nameMap = {}) {
  const out = {};
  for (const feat of geojson?.features || []) {
    const rawName = feat?.properties?.name;
    if (!rawName || rawName === "Lake Victoria") continue;
    const acc = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    collectCoords(feat?.geometry?.coordinates, acc);
    if (Number.isFinite(acc.minX)) {
      const box = {
        center: [(acc.minX + acc.maxX) / 2, (acc.minY + acc.maxY) / 2],
        spanX: Math.max(0.15, acc.maxX - acc.minX),
        spanY: Math.max(0.15, acc.maxY - acc.minY),
      };
      out[rawName.toLowerCase()] = box;
      const mapped = nameMap[rawName];
      if (mapped) out[mapped.toLowerCase()] = box;
    }
  }
  return out;
}

export default function UgandaDistrictMapCanvas({
  seriesName = "Uganda Districts",
  seriesData = [],
  nameMap = undefined,
  tooltipFormatter,
  onDistrictClick,
  onBackgroundClick,
  zoomDistrict = "",
  isolateDistrict = "",
  silentUnmatched = false,
  selectedMode = "single",
  emphasisColor = "#fcdc04",
  showWaterBodies = false,
  loading = false,
  className = "ov-map-box",
  ariaLabel = "Uganda districts choropleth map",
}) {
  const boxRef = useRef(null);
  const [geoReady, setGeoReady] = useState(showWaterBodies ? registeredUgandaWithWater : registeredUganda);
  const [geoError, setGeoError] = useState("");

  useEffect(() => {
    const alreadyReady = showWaterBodies ? registeredUgandaWithWater : registeredUganda;
    if (alreadyReady) {
      setGeoReady(true);
      return;
    }
    let cancelled = false;
    fetch("/uganda-districts.geojson")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((geojson) => {
        if (cancelled) return;
        cachedRawGeojson = geojson;
        const cleaned = {
          ...geojson,
          features: (geojson.features || []).filter((f) => f?.properties?.name !== "Lake Victoria"),
        };
        cachedBboxes = buildFeatureBboxes(cleaned, {
          Kalanga: "Kalangala",
          Kitagwenga: "Kitagwenda",
          Rubirzi: "Rubirizi",
          "Madi Okollo": "Madi-Okollo",
        });
        if (!echarts.getMap(UGANDA_MAP_NAME)) {
          echarts.registerMap(UGANDA_MAP_NAME, geojson);
        }
        registeredUganda = true;
        if (!echarts.getMap(UGANDA_MAP_WITH_WATER_NAME)) {
          echarts.registerMap(UGANDA_MAP_WITH_WATER_NAME, geojson);
        }
        registeredUgandaWithWater = true;
        setGeoReady(true);
      })
      .catch((e) => {
        if (!cancelled) setGeoError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [showWaterBodies]);

  useEffect(() => {
    if (!geoReady || !boxRef.current || loading) return;
    const chart = echarts.init(boxRef.current);
    boxRef.current.__echarts_inst__ = chart;

    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let mapName = showWaterBodies ? UGANDA_MAP_WITH_WATER_NAME : UGANDA_MAP_NAME;
    let zoomOpts = { layoutCenter: ["50%", "50%"], layoutSize: "96%", zoom: 1 };

    if (isolateDistrict && cachedRawGeojson) {
      const targetLower = isolateDistrict.toLowerCase();
      const matchedFeat = (cachedRawGeojson.features || []).find((f) => {
        const raw = (f?.properties?.name || "").toLowerCase();
        const mapped = (nameMap && f?.properties?.name && nameMap[f.properties.name] ? nameMap[f.properties.name] : "").toLowerCase();
        return raw === targetLower || mapped === targetLower;
      });
      if (matchedFeat) {
        const slug = targetLower.replace(/[^a-z0-9]+/g, "-");
        const isoMapName = `uganda-district-isolated-${slug}`;
        if (!echarts.getMap(isoMapName)) {
          echarts.registerMap(isoMapName, {
            type: "FeatureCollection",
            features: [matchedFeat],
          });
        }
        mapName = isoMapName;
        zoomOpts = { layoutCenter: ["50%", "50%"], layoutSize: "84%", zoom: 1 };
      }
    } else if (zoomDistrict) {
      const box = cachedBboxes[zoomDistrict.toLowerCase()];
      if (box) {
        // Uganda spans roughly 5.6 deg lon x 5.7 deg lat; compute zoom from district bbox so it fills >=60% of map panel
        const z = Math.min(14, Math.max(4.5, Number((5.8 / Math.max(box.spanX, box.spanY)).toFixed(2))));
        zoomOpts = {
          center: box.center,
          zoom: z,
        };
      }
    }

    const baseSeries = {
      name: seriesName,
      type: "map",
      map: mapName,
      ...(nameMap ? { nameMap } : {}),
      roam: false,
      ...zoomOpts,
      selectedMode,
      emphasis: {
        label: { show: Boolean(isolateDistrict) },
        itemStyle: { areaColor: emphasisColor, borderColor: "#173456", borderWidth: 1.5 },
      },
      select: {
        label: { show: false },
        itemStyle: { borderColor: "#173456", borderWidth: 2.5 },
      },
      itemStyle: {
        areaColor: MAP_NO_RECORDS_COLOR,
        borderColor: "#ffffff",
        borderWidth: 1.5,
      },
      ...(silentUnmatched ? { silent: true } : {}),
      data: seriesData,
    };

    chart.setOption({
      animation: !reduceMotion,
      animationDuration: reduceMotion ? 0 : 300,
      animationDurationUpdate: reduceMotion ? 0 : 320,
      tooltip: withBodyTooltip({
        trigger: "item",
        formatter: tooltipFormatter,
      }),
      series: [baseSeries],
    });

    if (onDistrictClick) {
      chart.on("click", (params) => {
        onDistrictClick(params);
      });
    }
    if (onBackgroundClick) {
      chart.getZr().on("click", (ev) => {
        if (!ev?.target && isolateDistrict) {
          onBackgroundClick();
        }
      });
    }

    let rafId = null;
    const doResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!chart.isDisposed()) {
          chart.resize({ animation: { duration: 0 } });
        }
      });
    };
    const onResizeObserver = () => {
      if (typeof window !== "undefined" && window.__ovSidebarAnimating) return;
      doResize();
    };
    const onSidebarSettled = () => {
      doResize();
    };

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onResizeObserver);
      ro.observe(boxRef.current);
    }
    window.addEventListener("resize", doResize);
    window.addEventListener("ov:sidebar-settled", onSidebarSettled);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", doResize);
      window.removeEventListener("ov:sidebar-settled", onSidebarSettled);
      chart.dispose();
    };
  }, [geoReady, seriesName, seriesData, nameMap, tooltipFormatter, onDistrictClick, onBackgroundClick, zoomDistrict, isolateDistrict, silentUnmatched, selectedMode, emphasisColor, showWaterBodies, loading]);

  if (geoError) {
    return <div className="ov-empty" role="alert">Map boundary load failed: {geoError}</div>;
  }
  if (loading || !geoReady) {
    return <div className="ov-empty" role="status">Loading Uganda districts map...</div>;
  }
  return <div ref={boxRef} className={className} aria-label={ariaLabel} />;
}
