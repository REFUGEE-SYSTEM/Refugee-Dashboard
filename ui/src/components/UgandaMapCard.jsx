import React, { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";

let registeredUganda = false;

export const HIGHLIGHTED_DISTRICTS = [
  { name: "Isingiro", displayName: "Isingiro", color: "#EA580C" },
  { name: "Adjumani", displayName: "Adjumani", color: "#7E22CE" },
  { name: "Yumbe", displayName: "Yumbe", color: "#15803D" },
  { name: "Madi Okollo", displayName: "Madi-Okollo", color: "#BE185D" },
  { name: "Terego", displayName: "Terego", color: "#C27803" },
  { name: "Kiryandongo", displayName: "Kiryandongo", color: "#991B1B" },
];

function displayDistrictName(name) {
  if (!name) return "";
  return name.toLowerCase() === "madi okollo" ? "Madi-Okollo" : name;
}

const HIGHLIGHT_BY_KEY = Object.fromEntries(
  HIGHLIGHTED_DISTRICTS.map((d) => [d.name.toLowerCase(), d])
);

const OTHER_WITH_RECORDS_COLOR = "#78716C";
const NO_RECORDS_COLOR = "#F3F4F6";

function formatDistrictCount(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  if (v > 0 && v < 5) return "<5";
  return typeof v === "number" ? v.toLocaleString() : String(v);
}

export default function UgandaMapCard({
  districtsData,
  selectedDistrict,
  onSelectDistrict,
  loading,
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

    const seriesData = [];
    const seen = new Set();

    // Always include the 6 highlighted districts (coloured even when count = 0)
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
        smallGroup: Boolean(it?.small_group),
        selected: isSelected,
        itemStyle: {
          areaColor: hd.color,
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2.5 : 1.5,
        },
        label: {
          show: true,
          formatter: () => hd.displayName,
          color: "#111827",
          fontSize: 10,
          fontWeight: 700,
          textBorderColor: "#ffffff",
          textBorderWidth: 2.5,
        },
      });
    });

    // Other districts with >= 1 refugee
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
        smallGroup: Boolean(it.small_group),
        selected: isSelected,
        itemStyle: {
          areaColor: OTHER_WITH_RECORDS_COLOR,
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2.5 : 1.5,
        },
      });
    });

    chart.setOption({
      tooltip: {
        trigger: "item",
        formatter: (params) => {
          const label = displayDistrictName(params.name);
          const d = params.data;
          if (!d || d.value === undefined || Number.isNaN(d.value) || d.value === 0) {
            return `${label}: 0`;
          }
          return `${label}: ${d.rawText ?? d.value}`;
        },
      },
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
            label: { show: true, color: "#111827", fontWeight: 700, textBorderColor: "#ffffff", textBorderWidth: 2 },
            itemStyle: { areaColor: "#fcdc04", borderColor: "#173456", borderWidth: 1.5 },
          },
          select: {
            label: { show: true, color: "#111827", fontWeight: 700, textBorderColor: "#ffffff", textBorderWidth: 2 },
            itemStyle: { borderColor: "#173456", borderWidth: 2.5 },
          },
          itemStyle: {
            areaColor: NO_RECORDS_COLOR,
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

    const onResize = () => chart.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [geoReady, byDistrictLower, items, selectedDistrict, loading, onSelectDistrict]);

  return (
    <section className="ov-card ov-map-panel" aria-label="Uganda Districts Map">
      <div className="ov-card-head">
        <div>
          <h3>Refugees by District (Current Settlement)</h3>
          <div className="ov-map-sub">
            {matchedTotal} mapped · {totalCount - matchedTotal} unmapped / unspecified
            {unmapped.length > 0 && (
              <span title={unmapped.map((u) => `${u.label}: ${u.value}`).join(", ")}>
                {" "}({unmapped.map((u) => u.label).join(", ")})
              </span>
            )}
          </div>
        </div>
        {selectedDistrict && (
          <button
            type="button"
            className="ov-chip-clear"
            onClick={() => onSelectDistrict("")}
            aria-label={`Clear district filter ${displayDistrictName(selectedDistrict)}`}
          >
            District: {displayDistrictName(selectedDistrict)} ✕
          </button>
        )}
      </div>

      {geoError ? (
        <div className="ov-empty" role="alert">Map boundary load failed: {geoError}</div>
      ) : loading || !geoReady ? (
        <div className="ov-empty" role="status">Loading Uganda districts map...</div>
      ) : (
        <div className="ov-map-body">
          <div ref={boxRef} className="ov-map-box" aria-label="Uganda districts choropleth map" />
          <ul className="ov-map-legend" aria-label="Map district legend">
            {HIGHLIGHTED_DISTRICTS.map((hd) => {
              const it = byDistrictLower[hd.name.toLowerCase()];
              const txt = it ? formatDistrictCount(it) : "0";
              return (
                <li key={hd.name} className="ov-map-leg-item">
                  <span className="ov-map-swatch" style={{ backgroundColor: hd.color }} />
                  <span className="ov-map-leg-name">{hd.displayName}</span>
                  <strong className="ov-map-leg-cnt">{txt}</strong>
                </li>
              );
            })}
            <li className="ov-map-leg-item ov-map-leg-sep">
              <span className="ov-map-swatch" style={{ backgroundColor: OTHER_WITH_RECORDS_COLOR }} />
              <span className="ov-map-leg-name">Other districts with records</span>
            </li>
            <li className="ov-map-leg-item">
              <span className="ov-map-swatch ov-map-swatch--border" style={{ backgroundColor: NO_RECORDS_COLOR }} />
              <span className="ov-map-leg-name">No records</span>
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}
