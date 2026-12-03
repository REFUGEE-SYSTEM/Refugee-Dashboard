import React, { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { AXIS_TEXT, PANEL_HUES, PRIMARY_INK } from "../config/paletteTokens.js";
import { withBodyTooltip } from "../utils/tooltipConfig.js";
import {
  buildLayerPolygon,
  computeLedgerLayout,
  niceTicks,
  projectPoint,
} from "../utils/ledgerProjection.js";

function formatStepLabel(ts, stepUnit) {
  if (!ts) return "";
  if (stepUnit === "hour") {
    // "2026-11-27 04:00" -> "11-27 04h"
    const m = ts.match(/^\d{4}-(\d{2}-\d{2})\s+(\d{2})/);
    return m ? `${m[1]} ${m[2]}h` : ts.slice(5, 13);
  }
  return ts.slice(5);
}

export function buildLedgerAriaLabel(layers, timeSteps, side, sideTotal) {
  const sideWord = side === "credits" ? "credits" : "debits";
  const envCount = layers.length;
  const from = timeSteps[0] || "";
  const to = timeSteps[timeSteps.length - 1] || "";
  return `Treasury ${sideWord} of ${Number(sideTotal || 0).toLocaleString()} UGX across ${envCount} envelope layer${envCount === 1 ? "" : "s"}${from ? ` from ${from} to ${to}` : ""}`;
}

export default function BridgeLedgerLayersCard({
  ledgerData,
  side = "debits",
  loading = false,
  className = "ov-ledger-canvas",
}) {
  const boxRef = useRef(null);
  const chartRef = useRef(null);
  const [hoveredLayerIdx, setHoveredLayerIdx] = useState(null);

  const layers = ledgerData?.layers || [];
  const timeSteps = ledgerData?.time_steps || [];
  const stepUnit = ledgerData?.step_unit || "day";
  const ramp = PANEL_HUES.payments.bankLedger.ramp;
  const topEdges = PANEL_HUES.payments.bankLedger.topEdges;

  const sideValuesKey = side === "credits" ? "credits" : "debits";
  const sideTotalKey = side === "credits" ? "total_credit" : "total_debit";
  const sideTotal = useMemo(
    () => layers.reduce((acc, l) => acc + Number(l[sideTotalKey] || 0), 0),
    [layers, sideTotalKey]
  );

  const maxStepVal = useMemo(() => {
    let m = 0;
    for (const l of layers) {
      for (const v of l[sideValuesKey] || []) {
        m = Math.max(m, Number(v || 0));
      }
    }
    return Math.max(1, m);
  }, [layers, sideValuesKey]);

  const ariaLabel = useMemo(
    () => buildLedgerAriaLabel(layers, timeSteps, side, sideTotal),
    [layers, timeSteps, side, sideTotal]
  );

  // Assign ramp colours back-to-front so front-most layer always gets deepest colour (#143F62)
  const layerColors = useMemo(() => {
    const n = layers.length;
    if (!n) return [];
    return layers.map((_, idx) => {
      const rampIdx = Math.min(
        ramp.length - 1,
        Math.max(0, ramp.length - n + idx)
      );
      return {
        fill: ramp[rampIdx],
        topEdge: topEdges[rampIdx],
      };
    });
  }, [layers, ramp, topEdges]);

  useEffect(() => {
    if (!boxRef.current || loading || !layers.length || sideTotal <= 0) return;
    const chart = echarts.init(boxRef.current);
    chartRef.current = chart;
    boxRef.current.__echarts_inst__ = chart;

    const buildOption = (hoverIdx) => {
      const ticks = niceTicks(maxStepVal, 4);
      const scaleMax = ticks[ticks.length - 1];
      const nSteps = Math.max(1, timeSteps.length);
      const nLayers = layers.length;

      // Pick at most 4 evenly spaced time tick indices (3 on narrow panels) to prevent overlap
      const chartW = chart.getWidth();
      const maxDateTicks = Math.min(chartW < 440 ? 3 : 4, nSteps);
      const tickIndices = new Set();
      if (nSteps <= maxDateTicks) {
        for (let i = 0; i < nSteps; i++) tickIndices.add(i);
      } else {
        for (let k = 0; k < maxDateTicks; k++) {
          tickIndices.add(Math.round((k * (nSteps - 1)) / (maxDateTicks - 1)));
        }
      }

      const layerItems = layers.map((layer, lIdx) => ({
        name: layer.label,
        layerIdx: lIdx,
        values: layer[sideValuesKey] || [],
        total: Number(layer[sideTotalKey] || 0),
        value: lIdx,
      }));

      return {
        animation: false,
        tooltip: withBodyTooltip({
          trigger: "item",
          formatter: (params) => {
            const d = params?.data;
            if (!d || d.layerIdx === undefined) return "";
            const layer = layers[d.layerIdx];
            if (!layer) return "";
            const vals = layer[sideValuesKey] || [];
            // Pick nearest time step from mouse x coordinate if available, else show peak + total
            const sideLbl = side === "credits" ? "Credit" : "Debit";
            const chartW = chart.getWidth();
            const chartH = chart.getHeight();
            const layout = computeLedgerLayout(chartW, chartH, nSteps, nLayers, scaleMax);
            let stepIdx = 0;
            const evX = params?.event?.offsetX;
            if (typeof evX === "number" && nSteps > 1) {
              const depth = nLayers - 1 - d.layerIdx;
              const estT = Math.round((evX - layout.originX - depth * layout.dxL) / Math.max(1, layout.dxT));
              stepIdx = Math.max(0, Math.min(nSteps - 1, estT));
            }
            const stepStr = timeSteps[stepIdx] || "";
            const stepVal = Number(vals[stepIdx] || 0);
            return (
              `<b>${layer.label}</b><br/>` +
              `${stepStr ? `${stepStr}<br/>` : ""}` +
              `${sideLbl} (step): <b>${stepVal.toLocaleString()} UGX</b><br/>` +
              `Layer total (${sideLbl.toLowerCase()}s): <b>${Number(layer[sideTotalKey] || 0).toLocaleString()} UGX</b>`
            );
          },
        }),
        series: [
          // Axes, back-wall grid, and front reflection (non-interactive)
          {
            type: "custom",
            coordinateSystem: "none",
            silent: true,
            z: 1,
            renderItem: (_params, api) => {
              const w = api.getWidth();
              const h = api.getHeight();
              const layout = computeLedgerLayout(w, h, nSteps, nLayers, scaleMax);
              const children = [];
              const tiltAngle = Math.atan2(-layout.dyT, Math.max(1, layout.dxT));

              // Back-wall horizontal-tilted grid lines & right value ticks
              for (const tVal of ticks) {
                const p0 = projectPoint(layout, 0, tVal, 0);
                const p1 = projectPoint(layout, nSteps - 1, tVal, 0);
                children.push({
                  type: "line",
                  shape: { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1] },
                  style: { stroke: "#E2E8F0", lineWidth: 1 },
                });
                children.push({
                  type: "text",
                  style: {
                    text: Number(tVal).toLocaleString(),
                    x: p1[0] + 8,
                    y: p1[1],
                    textAlign: "left",
                    textVerticalAlign: "middle",
                    fontSize: 11,
                    fill: AXIS_TEXT,
                  },
                });
              }

              // Right value axis spine & "UGX" unit label
              const rBot = projectPoint(layout, nSteps - 1, 0, 0);
              const rTop = projectPoint(layout, nSteps - 1, scaleMax, 0);
              children.push({
                type: "line",
                shape: { x1: rBot[0], y1: rBot[1], x2: rTop[0], y2: rTop[1] },
                style: { stroke: "#94A3B8", lineWidth: 1.2 },
              });
              children.push({
                type: "text",
                style: {
                  text: "UGX",
                  x: rTop[0] + 8,
                  y: Math.max(10, rTop[1] - 14),
                  textAlign: "left",
                  textVerticalAlign: "middle",
                  fontSize: 11,
                  fontWeight: 700,
                  fill: PRIMARY_INK,
                },
              });

              // Faint shadow/reflection strip under front baseline
              const fStart = projectPoint(layout, 0, 0, nLayers - 1);
              const fEnd = projectPoint(layout, nSteps - 1, 0, nLayers - 1);
              children.push({
                type: "polygon",
                shape: {
                  points: [
                    fStart,
                    fEnd,
                    [fEnd[0], Math.min(h - 2, fEnd[1] + 14)],
                    [fStart[0], Math.min(h - 2, fStart[1] + 14)],
                  ],
                },
                style: {
                  fill: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: "rgba(20, 63, 98, 0.10)" },
                    { offset: 1, color: "rgba(20, 63, 98, 0.0)" },
                  ]),
                },
              });

              // Front diagonal time axis & DATE title
              children.push({
                type: "line",
                shape: { x1: fStart[0], y1: fStart[1], x2: fEnd[0], y2: fEnd[1] },
                style: { stroke: "#64748B", lineWidth: 1.5 },
              });
              children.push({
                type: "text",
                style: {
                  text: "DATE",
                  x: 6,
                  y: Math.min(h - 10, fStart[1] + 12),
                  textAlign: "left",
                  textVerticalAlign: "middle",
                  fontSize: 11,
                  fontWeight: 700,
                  fill: PRIMARY_INK,
                },
              });

              // Rotated date tick labels along front edge
              for (const ti of tickIndices) {
                const pt = projectPoint(layout, ti, 0, nLayers - 1);
                children.push({
                  type: "line",
                  shape: { x1: pt[0], y1: pt[1], x2: pt[0], y2: pt[1] + 4 },
                  style: { stroke: "#64748B", lineWidth: 1 },
                });
                children.push({
                  type: "text",
                  x: pt[0] + 6,
                  y: Math.min(h - 10, pt[1] + 15),
                  rotation: tiltAngle,
                  style: {
                    text: formatStepLabel(timeSteps[ti], stepUnit),
                    textAlign: "center",
                    textVerticalAlign: "middle",
                    fontSize: 11,
                    fill: AXIS_TEXT,
                  },
                });
              }

              return { type: "group", children };
            },
            data: [0],
          },
          // Interactive 2.5D area layers (back to front)
          {
            type: "custom",
            coordinateSystem: "none",
            z: 2,
            renderItem: (params, api) => {
              const lIdx = params.dataIndex;
              const layer = layers[lIdx];
              if (!layer) return null;
              const w = api.getWidth();
              const h = api.getHeight();
              const layout = computeLedgerLayout(w, h, nSteps, nLayers, scaleMax);
              const vals = layer[sideValuesKey] || [];
              const { polygonPoints, topEdgePoints } = buildLayerPolygon(layout, vals, lIdx);
              const col = layerColors[lIdx] || { fill: "#25688A", topEdge: "#4B8CAD" };
              const opacity = hoverIdx === null ? 0.94 : hoverIdx === lIdx ? 1.0 : 0.35;

              return {
                type: "group",
                children: [
                  {
                    type: "polygon",
                    shape: { points: polygonPoints },
                    style: {
                      fill: col.fill,
                      opacity,
                    },
                  },
                  {
                    type: "polyline",
                    shape: { points: topEdgePoints },
                    style: {
                      fill: "none",
                      stroke: col.topEdge,
                      lineWidth: hoverIdx === lIdx ? 2.5 : 1.5,
                      opacity,
                    },
                  },
                ],
              };
            },
            data: layerItems,
          },
        ],
      };
    };

    chart.setOption(buildOption(hoveredLayerIdx));

    const onOver = (params) => {
      if (params?.seriesIndex === 1 && typeof params.dataIndex === "number") {
        setHoveredLayerIdx(params.dataIndex);
      }
    };
    const onOut = () => setHoveredLayerIdx(null);
    chart.on("mouseover", onOver);
    chart.on("globalout", onOut);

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
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onResizeObserver);
      ro.observe(boxRef.current);
    }
    window.addEventListener("resize", doResize);
    window.addEventListener("ov:sidebar-settled", doResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", doResize);
      window.removeEventListener("ov:sidebar-settled", doResize);
      chart.off("mouseover", onOver);
      chart.off("globalout", onOut);
      chart.dispose();
    };
  }, [layers, timeSteps, stepUnit, side, sideValuesKey, sideTotalKey, sideTotal, maxStepVal, layerColors, loading]);

  // Fast highlight update when hovering legend or polygon without re-creating chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || chart.isDisposed() || !layers.length) return;
    chart.setOption({
      series: [
        {},
        {
          renderItem: (params, api) => {
            const lIdx = params.dataIndex;
            const layer = layers[lIdx];
            if (!layer) return null;
            const ticks = niceTicks(maxStepVal, 4);
            const scaleMax = ticks[ticks.length - 1];
            const layout = computeLedgerLayout(api.getWidth(), api.getHeight(), Math.max(1, timeSteps.length), layers.length, scaleMax);
            const { polygonPoints, topEdgePoints } = buildLayerPolygon(layout, layer[sideValuesKey] || [], lIdx);
            const col = layerColors[lIdx] || { fill: "#25688A", topEdge: "#4B8CAD" };
            const opacity = hoveredLayerIdx === null ? 0.94 : hoveredLayerIdx === lIdx ? 1.0 : 0.35;
            return {
              type: "group",
              children: [
                {
                  type: "polygon",
                  shape: { points: polygonPoints },
                  style: {
                    fill: col.fill,
                    opacity,
                  },
                },
                {
                  type: "polyline",
                  shape: { points: topEdgePoints },
                  style: { fill: "none", stroke: col.topEdge, lineWidth: hoveredLayerIdx === lIdx ? 2.5 : 1.5, opacity },
                },
              ],
            };
          },
        },
      ],
    });
  }, [hoveredLayerIdx, layers, timeSteps, maxStepVal, sideValuesKey, layerColors]);

  if (loading) {
    return <div className="empty-state" role="status">Loading…</div>;
  }
  if (!layers.length || sideTotal <= 0) {
    return <div className="empty-state">No bank ledger data in this selection</div>;
  }

  return (
    <div className="ov-ledger-wrap">
      <div className="ov-ledger-stage">
        <ul className="ov-ledger-legend" aria-label="Bank ledger envelope layers">
          {layers.map((l, idx) => {
            const col = layerColors[idx]?.fill || "#25688A";
            const active = hoveredLayerIdx === idx;
            const dimmed = hoveredLayerIdx !== null && hoveredLayerIdx !== idx;
            return (
              <li
                key={l.id}
                className={`ov-ledger-leg-item${active ? " is-active" : ""}${dimmed ? " is-dimmed" : ""}`}
                onMouseEnter={() => setHoveredLayerIdx(idx)}
                onMouseLeave={() => setHoveredLayerIdx(null)}
              >
                <span className="ov-ledger-swatch" style={{ backgroundColor: col }} />
                <span className="ov-ledger-leg-name" title={l.label}>{l.label}</span>
                <strong className="ov-ledger-leg-val">{Number(l[sideTotalKey] || 0).toLocaleString()}</strong>
              </li>
            );
          })}
        </ul>
        <div
          ref={boxRef}
          className={className}
          role="img"
          aria-label={ariaLabel}
        />
      </div>
      {timeSteps.length < 3 && (
        <div className="ov-map-hint">Few days of data yet</div>
      )}
    </div>
  );
}
