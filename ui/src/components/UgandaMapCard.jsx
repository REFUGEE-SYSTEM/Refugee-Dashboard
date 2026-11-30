import React, { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";

let registeredUganda = false;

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
  const matchedTotal = districtsData?.matched_count?.value ?? 0;
  const totalCount = districtsData?.total_count?.value ?? 0;

  useEffect(() => {
    if (!geoReady || !boxRef.current || loading) return;
    const chart = echarts.init(boxRef.current);

    const seriesData = items.map((it) => ({
      name: it.district,
      value: it.suppressed ? 1 : (it.value ?? 0),
      rawValue: it.suppressed ? `<${it.threshold}` : it.value,
      smallGroup: Boolean(it.small_group),
      selected: selectedDistrict && it.district.toLowerCase() === selectedDistrict.toLowerCase(),
    }));

    chart.setOption({
      tooltip: {
        trigger: "item",
        formatter: (params) => {
          const d = params.data;
          if (!d || d.value === undefined || Number.isNaN(d.value) || d.value === 0) {
            return `${params.name}: No recorded refugees`;
          }
          const flag = d.smallGroup ? " (<5 small group)" : "";
          return `${params.name}: ${d.rawValue ?? d.value}${flag}`;
        },
      },
      visualMap: {
        type: "piecewise",
        orient: "horizontal",
        left: "center",
        bottom: 0,
        pieces: [
          { value: 0, label: "None (0)", color: "#e2e8f0" },
          { min: 1, max: 4, label: "Few (<5)", color: "#93c5fd" },
          { min: 5, label: "Many (5+)", color: "#1764c0" },
        ],
        textStyle: { color: "#173456", fontSize: 11 },
      },
      series: [
        {
          name: "Refugees by District",
          type: "map",
          map: "uganda-districts",
          roam: false,
          selectedMode: "single",
          emphasis: {
            label: { show: false },
            itemStyle: { areaColor: "#fcdc04", borderColor: "#0f2f63", borderWidth: 1.5 },
          },
          select: {
            label: { show: false },
            itemStyle: { areaColor: "#123f83", borderColor: "#0f2f63", borderWidth: 1.5 },
          },
          itemStyle: {
            areaColor: "#e2e8f0",
            borderColor: "#94a3b8",
            borderWidth: 0.7,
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
  }, [geoReady, items, selectedDistrict, loading, onSelectDistrict]);

  return (
    <section className="ov-card" aria-label="Uganda Districts Map">
      <div className="ov-card-head">
        <h3>Refugees by District (Uganda)</h3>
        {selectedDistrict && (
          <button
            type="button"
            className="ov-chip-clear"
            onClick={() => onSelectDistrict("")}
            aria-label={`Clear district filter ${selectedDistrict}`}
          >
            District: {selectedDistrict} ✕
          </button>
        )}
      </div>

      {geoError ? (
        <div className="ov-empty" role="alert">Map boundary load failed: {geoError}</div>
      ) : loading || !geoReady ? (
        <div className="ov-empty" role="status">Loading Uganda districts map...</div>
      ) : (
        <>
          {matchedTotal === 0 && (
            <div className="ov-map-notice" role="status">
              No location recorded yet ({totalCount} records have no Uganda district assigned).
            </div>
          )}
          <div ref={boxRef} className="ov-map-box" aria-label="Uganda districts choropleth map" />
        </>
      )}
    </section>
  );
}
