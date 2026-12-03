import React, { useCallback, useMemo } from "react";
import { formatCodeLabel } from "../config/labels.js";
import UgandaDistrictMapCanvas, { MAP_NO_RECORDS_COLOR } from "./shared/UgandaDistrictMapCanvas.jsx";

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
export { MAP_NO_RECORDS_COLOR };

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

export function UgandaMapSectionLine() {
  return (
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
  );
}

export function UgandaMapLegend({
  byDistrictLower,
  showCounts = LEGEND_COUNTS_PANEL,
  selectedDistrict = "",
  onSelectDistrict,
  className = "",
}) {
  return (
    <ul className={`ov-map-legend ${className}`.trim()} aria-label="Map district legend">
      {HIGHLIGHTED_DISTRICTS.map((hd) => {
        const it = byDistrictLower[hd.name.toLowerCase()];
        const txt = it ? formatDistrictCount(it) : "0";
        const isActive = Boolean(selectedDistrict && selectedDistrict.toLowerCase() === hd.name.toLowerCase());
        return (
          <li key={hd.name} className={`ov-map-leg-item${isActive ? " is-active" : ""}`}>
            <button
              type="button"
              className={`ov-map-leg-btn${isActive ? " is-active" : ""}`}
              onClick={() => onSelectDistrict && onSelectDistrict(hd.name)}
              aria-pressed={isActive}
              aria-label={`${hd.displayName}: ${txt} registered refugees`}
            >
              <span className="ov-map-swatch" style={{ backgroundColor: hd.color }} />
              <span className="ov-map-leg-name">{hd.displayName}</span>
              {showCounts && <strong className="ov-map-leg-cnt">{txt}</strong>}
            </button>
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

export function getOtherStepColor(count) {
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

  const seriesData = useMemo(() => {
    const out = [];
    const seen = new Set();

    HIGHLIGHTED_DISTRICTS.forEach((hd) => {
      const key = hd.name.toLowerCase();
      seen.add(key);
      const it = byDistrictLower[key];
      const cnt = it ? (it.suppressed ? 1 : (it.value ?? 0)) : 0;
      const isSelected = Boolean(selectedDistrict && selectedDistrict.toLowerCase() === key);
      out.push({
        name: hd.name,
        value: cnt,
        rawText: it ? formatDistrictCount(it) : "0",
        selected: isSelected,
        itemStyle: {
          areaColor: hd.color,
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2.5 : 1.5,
        },
        label: isSelected
          ? { show: true, formatter: hd.displayName, fontSize: 12, fontWeight: 700, color: "#ffffff", textBorderColor: "#173456", textBorderWidth: 2 }
          : { show: false },
      });
    });

    items.forEach((it) => {
      const key = (it.district || "").toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      const cnt = it.suppressed ? 1 : (it.value ?? 0);
      if (cnt <= 0) return;
      const isSelected = Boolean(selectedDistrict && selectedDistrict.toLowerCase() === key);
      out.push({
        name: it.district,
        value: cnt,
        rawText: formatDistrictCount(it),
        selected: isSelected,
        itemStyle: {
          areaColor: getOtherStepColor(cnt),
          borderColor: isSelected ? "#173456" : "#ffffff",
          borderWidth: isSelected ? 2.5 : 1.5,
        },
        label: isSelected
          ? { show: true, formatter: displayDistrictName(it.district), fontSize: 12, fontWeight: 700, color: "#173456" }
          : { show: false },
      });
    });

    if (selectedDistrict && !seen.has(selectedDistrict.toLowerCase())) {
      out.push({
        name: selectedDistrict,
        value: 0,
        rawText: "0",
        selected: true,
        itemStyle: { areaColor: MAP_NO_RECORDS_COLOR, borderColor: "#173456", borderWidth: 2 },
        label: { show: true, formatter: displayDistrictName(selectedDistrict), fontSize: 12, fontWeight: 700, color: "#173456" },
      });
    }
    return out;
  }, [byDistrictLower, items, selectedDistrict]);

  const tooltipFormatter = useCallback((params) => {
    const label = displayDistrictName(params?.name || "");
    if (!label) return "";
    const d = params.data;
    if (!d || !Number.isFinite(Number(d.value)) || Number(d.value) === 0) {
      return `<b>${label}</b><br/>No refugees registered`;
    }
    return `<b>${label}</b><br/>Registered refugees: <b>${d.rawText ?? d.value}</b>`;
  }, []);

  const handleClick = useCallback(
    (params) => {
      if (params?.name) onSelectDistrict(params.name);
    },
    [onSelectDistrict]
  );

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
              {headerAction}
            </div>
          </div>

          <UgandaMapSectionLine />
        </>
      )}

      <div className="ov-map-body">
        <UgandaDistrictMapCanvas
          seriesName="Refugees by District"
          seriesData={seriesData}
          tooltipFormatter={tooltipFormatter}
          onDistrictClick={handleClick}
          onBackgroundClick={() => onSelectDistrict("")}
          isolateDistrict={selectedDistrict}
          selectedMode={false}
          loading={loading}
          className="ov-map-box"
        />
        {selectedDistrict && (
          <div className="ov-map-hint">Click the district or press Esc to show all districts</div>
        )}
        {!hideLegend && (
          <UgandaMapLegend
            byDistrictLower={byDistrictLower}
            showCounts={showLegendCounts}
            selectedDistrict={selectedDistrict}
            onSelectDistrict={onSelectDistrict}
          />
        )}
      </div>
    </section>
  );
}
