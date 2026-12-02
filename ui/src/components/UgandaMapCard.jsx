import React, { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { formatCodeLabel } from "../config/labels.js";
import { withBodyTooltip } from "../utils/tooltipConfig.js";

let registeredUganda = false;

export const LEGEND_COUNTS_PANEL = true;
export const LEGEND_COUNTS_EXPANDED = false;

export const HIGHLIGHTED_DISTRICTS = [
  { name: "Isingiro", displayName: "Isingiro", color: "#C26504" },
  { name: "Adjumani", displayName: "Adjumani", color: "#7C5CD6" },
  { name: "Yumbe", displayName: "Yumbe", color: "#178559" },
  { name: "Madi Okollo", displayName: "Madi-Okollo", color: "#D1457F" },
  { name: "Terego", displayName: "Terego", color: "#8A6A2C" },
  { name: "Kiryandongo", displayName: "Kiryandongo", color: "#9E2A2B" },
];

export const MAP_OTHER_STEPS = ["#F3E3C3", "#E8CC98", "#DDB570"];
export const MAP_NO_RECORDS_COLOR = "#EDF4F6";

export function displayDistrictName(name) {
  if (!name) return "";
  return name.toLowerCase() === "madi okollo" ? "Madi-Okollo" : name;
}

export function formatDistrictCount(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
}

export function UgandaMapLegend({ byDistrictLower, showCounts = LEGEND_COUNTS_PANEL, className = "" }) {
  return (
    <ul className={`ov-map-legend ${className}`.trim()} aria-label="Map district legend">
      {HIGHLIGHTED_DISTRICTS.map((hd) => {
        const it = byDistrictLower[hd.name.toLowerCase()];
        const txt = it ? formatDistrictCount(it) : "0";
        return (
          <li key={hd.name} className="ov-map-leg-item">
            <span className="ov-map-swatch" style={{ backgroundColor: hd.color }} />
            <span className="ov-map-leg-name">{hd.displayName}</span>
            {showCounts && <strong className="ov-map-leg-cnt">{txt}</strong>}
          </li>
        );
      })}
      <li className="ov-map-leg-item ov-map-leg-wide">
        <span className="ov-map-swatch-scale" aria-hidden="true">
          {MAP_OTHER_STEPS.map((c) => (
            <span key={c} style={{ backgroundColor: c }} />
          ))}
        </span>
        <span className="ov-map-leg-name">Other districts with records</span>
      </li>
      <li className="ov-map-leg-item ov-map-leg-wide">
        <span className="ov-map-swatch ov-map-swatch--border" style={{ backgroundColor: MAP_NO_RECORDS_COLOR }} />
        <span className="ov-map-leg-name">No records</span>
      </li>
    </ul>
  );
}

function getOtherStepColor(count) {
  if (count >= 3) return MAP_OTHER_STEPS[2];
  if (count === 2) return MAP_OTHER_STEPS[1];
  return MAP_OTHER_STEPS[0];
}

export default function UgandaMapCard({
  districtsData,
  selectedDistrict,
  onSelectDistrict,
  loading,
  headerAction = null,
  className = "",
  hideHeader = false,
  hideLegend = false,
  showLegendCounts = LEGEND_COUNTS_PANEL,
}) {
  const boxRef = useRef(null);
  const [geoReady, setGeoReady] = useState(registeredUganda);
  const [geoError, setGeoError] = useState("");

  useEffect(() => {
    if (registeredUganda) {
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
        echarts.registerMap("uganda-districts", geojson);
        registeredUganda = true;
        setGeoReady(true);
      })
      .catch((e) => {
        if (!cancelled) setGeoError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const items = districtsData?.items || [];
  const unmapped = districtsData?.unmapped || [];
  const matchedTotal = districtsData?.matched_count?.value ?? 0;
  const totalCount = districtsData?.total_count?.value ?? 0;
  const notMappedCount = Math.max(0, totalCount - matchedTotal);

  const unmappedTooltip = unmapped
    .map((u) => {
      const cnt = formatDistrictCount(u);
      return `${formatCodeLabel(u.label)}: ${cnt}`;
    })
    .join(", ");

  const byDistrictLower = useMemo(() => {
    const map = {};
    items.forEach((it) => {
      if (it.district) map[it.district.toLowerCase()] = it;
    });
    return map;
  }, [items]);

  useEffect(() => {
    if (!geoReady || !boxRef.current || loading) return;
    const chart = echarts.init(boxRef.current);
    boxRef.current.__echarts_inst__ = chart;

    const seriesData = [];
    const seen = new Set();

    HIGHLIGHTED_DISTRICTS.forEach((hd) => {
      const key = hd.name.toLowerCase();
      seen.add(key);
      const it = byDistrictLower[key];
      const cnt = it ? (it.suppressed ? 1 : (it.value ?? 0)) : 0;
      const isSelected = Boolean(selectedDistrict && selectedDistrict.toLowerCase() === key);
      seriesData.push({
        name: hd.name,
        value: cnt,
        rawText: it ? formatDistrictCount(it) : "0",
        selected: isSelected,
        itemStyle: {
          areaColor: hd.color,
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2.5 : 1.5,
        },
        label: { show: false },
      });
    });

    items.forEach((it) => {
      const key = (it.district || "").toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      const cnt = it.suppressed ? 1 : (it.value ?? 0);
      if (cnt <= 0) return;
      const isSelected = Boolean(selectedDistrict && selectedDistrict.toLowerCase() === key);
      seriesData.push({
        name: it.district,
        value: cnt,
        rawText: formatDistrictCount(it),
        selected: isSelected,
        itemStyle: {
          areaColor: getOtherStepColor(cnt),
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2.5 : 1.5,
        },
        label: { show: false },
      });
    });

    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    chart.setOption({
      animation: !reduceMotion,
      animationDuration: reduceMotion ? 0 : 300,
      tooltip: withBodyTooltip({
        trigger: "item",
        formatter: (params) => {
          const label = displayDistrictName(params.name);
          const d = params.data;
          if (!d || d.value === undefined || Number.isNaN(d.value) || d.value === 0) {
            return `${label}: 0`;
          }
          return `${label}: ${d.rawText ?? d.value}`;
        },
      }),
      series: [
        {
          name: "Refugees by District",
          type: "map",
          map: "uganda-districts",
          roam: false,
          layoutCenter: ["50%", "50%"],
          layoutSize: "96%",
          selectedMode: "single",
          emphasis: {
            label: { show: false },
            itemStyle: { areaColor: "#fcdc04", borderColor: "#173456", borderWidth: 1.5 },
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
          data: seriesData,
        },
      ],
    });

    chart.on("click", (params) => {
      if (params?.name) {
        onSelectDistrict(params.name);
      }
    });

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
  }, [geoReady, byDistrictLower, items, selectedDistrict, loading, onSelectDistrict]);

  return (
    <section className={`ov-card ov-map-panel ${className}`.trim()} aria-label="Uganda Districts Map">
      {!hideHeader && (
        <>
          <div className="ov-card-head">
            <div className="ov-map-title-wrap">
              <h3>Refugees by District</h3>
              <div className="ov-map-sub" title={unmappedTooltip || undefined}>
                {matchedTotal} mapped · {notMappedCount} not mapped to a district
              </div>
            </div>
            <div className="ov-card-head-right">
              {selectedDistrict && (
                <button
                  type="button"
                  className="ov-chip-clear"
                  onClick={() => onSelectDistrict("")}
                  aria-label={`Clear district filter ${displayDistrictName(selectedDistrict)}`}
                >
                  {displayDistrictName(selectedDistrict)} ✕
                </button>
              )}
              {headerAction}
            </div>
          </div>

          <div className="ov-map-section-line">
            <svg className="ov-map-pin-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path
                fill="currentColor"
                d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.2 4.5 8.5 4.5 8.5s4.5-5.3 4.5-8.5A4.5 4.5 0 0 0 8 1.5Zm0 6.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4Z"
              />
            </svg>
            <span className="ov-map-section-label">Uganda Map</span>
            <span className="ov-map-section-rule" aria-hidden="true" />
          </div>
        </>
      )}

      {geoError ? (
        <div className="ov-empty" role="alert">Map boundary load failed: {geoError}</div>
      ) : loading || !geoReady ? (
        <div className="ov-empty" role="status">Loading Uganda districts map...</div>
      ) : (
        <div className="ov-map-body">
          <div ref={boxRef} className="ov-map-box" aria-label="Uganda districts choropleth map" />
          {!hideLegend && (
            <UgandaMapLegend byDistrictLower={byDistrictLower} showCounts={showLegendCounts} />
          )}
        </div>
      )}
    </section>
  );
}
