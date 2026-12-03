import React, { useMemo } from "react";
import { AXIS_TEXT, PANEL_HUES, PRIMARY_INK } from "../config/paletteTokens.js";
import { fmtCell } from "../utils/formatters.js";
import EChartCard from "./EChartCard.jsx";

function formatBucketLabel(ts, stepUnit) {
  if (!ts) return "";
  if (stepUnit === "hour") {
    const m = ts.match(/^\d{4}-(\d{2}-\d{2})\s+(\d{2})/);
    return m ? `${m[1]} ${m[2]}h` : ts.slice(5, 13);
  }
  return ts.slice(5);
}

export default function BridgeLedgerHumpsCard({
  ledgerData,
  loading = false,
  className = "ov-humps-plot",
}) {
  const timeSteps = ledgerData?.time_steps || [];
  const debits = ledgerData?.debits || [];
  const credits = ledgerData?.credits || [];
  const debitCounts = ledgerData?.debit_counts || [];
  const creditCounts = ledgerData?.credit_counts || [];
  const stepUnit = ledgerData?.step_unit || "hour";
  const totals = ledgerData?.totals || {};
  const balance = ledgerData?.balance || {};

  const debTot = Number(totals.debit_ugx ?? 0);
  const credTot = Number(totals.credit_ugx ?? 0);
  const debTx = fmtCell(totals.debit_tx);
  const credTx = fmtCell(totals.credit_tx);
  const balanced = balance.balanced !== false && Number(balance.diff_ugx ?? 0) < 0.01;
  const diffUgx = Number(balance.diff_ugx ?? 0);

  const hues = PANEL_HUES.payments.bankLedger;

  const peakDebIdx = useMemo(() => {
    if (!debits.length) return 0;
    return debits.reduce((b, v, i) => (Number(v || 0) > Number(debits[b] || 0) ? i : b), 0);
  }, [debits]);

  const peakCredIdx = useMemo(() => {
    if (!credits.length) return 0;
    return credits.reduce((b, v, i) => (Number(v || 0) > Number(credits[b] || 0) ? i : b), 0);
  }, [credits]);

  const maxY = useMemo(
    () => Math.max(1, ...debits.map((v) => Number(v || 0)), ...credits.map((v) => Number(v || 0))),
    [debits, credits]
  );

  const option = useMemo(() => {
    if (!timeSteps.length || (debTot <= 0 && credTot <= 0)) return {};
    const labels = timeSteps.map((t) => formatBucketLabel(t, stepUnit));
    return {
      animation: false,
      color: [hues.debit, hues.credit],
      tooltip: {
        trigger: "axis",
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const ts = timeSteps[idx] || "";
          const dVal = Number(debits[idx] || 0).toLocaleString();
          const cVal = Number(credits[idx] || 0).toLocaleString();
          const dCnt = fmtCell(debitCounts[idx]);
          const cCnt = fmtCell(creditCounts[idx]);
          return (
            `<b>${ts}</b><br/>` +
            `<span style="font-size:11px">Unit: UGX · PBMS programme cycles</span><br/>` +
            `Debits: <b>${dVal} UGX</b> (${dCnt} tx)<br/>` +
            `Credits: <b>${cVal} UGX</b> (${cCnt} tx)`
          );
        },
      },
      grid: { left: 30, right: 30, top: 44, bottom: 24 },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: labels,
        axisLine: { lineStyle: { color: "#CBD5E1" } },
        axisTick: { show: false },
        axisLabel: { fontSize: 10.5, color: AXIS_TEXT, hideOverlap: true },
      },
      yAxis: {
        type: "value",
        min: 0,
        max: Math.ceil(maxY * 1.28),
        show: false,
      },
      series: [
        {
          name: "Debits",
          type: "line",
          smooth: 0.45,
          symbol: "circle",
          symbolSize: 5,
          showSymbol: false,
          lineStyle: { width: 2, color: hues.debitEdge },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hues.debitAreaTop },
                { offset: 1, color: hues.debitAreaBottom },
              ],
            },
          },
          data: debits.map((v) => Number(v || 0)),
        },
        {
          name: "Credits",
          type: "line",
          smooth: 0.45,
          symbol: "circle",
          symbolSize: 5,
          showSymbol: false,
          lineStyle: { width: 2, color: hues.creditEdge },
          areaStyle: {
            color: {
              type: "linear",
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: hues.creditAreaTop },
                { offset: 1, color: hues.creditAreaBottom },
              ],
            },
          },
          data: credits.map((v) => Number(v || 0)),
        },
        // Non-overlapping leader-line callouts above main hump of each series
        {
          type: "custom",
          coordinateSystem: "cartesian2d",
          silent: true,
          z: 5,
          renderItem: (_params, api) => {
            const pDeb = api.coord([peakDebIdx, Number(debits[peakDebIdx] || 0)]);
            const pCred = api.coord([peakCredIdx, Number(credits[peakCredIdx] || 0)]);
            const w = api.getWidth();
            const debEndX = Math.max(106, Math.min(w * 0.44, pDeb[0] - 14));
            const debBoxY = Math.max(14, pDeb[1] - 24);
            const credStartX = Math.min(w - 116, Math.max(debEndX + 20, pCred[0] + 16));
            const credBoxY = Math.max(14, pCred[1] - 24);

            return {
              type: "group",
              children: [
                // Debits leader + callout
                {
                  type: "polyline",
                  shape: { points: [[pDeb[0], pDeb[1]], [pDeb[0] - 8, debBoxY + 6], [debEndX, debBoxY + 6]] },
                  style: { fill: "none", stroke: hues.debit, lineWidth: 1.1 },
                },
                {
                  type: "circle",
                  shape: { cx: pDeb[0], cy: pDeb[1], r: 3.2 },
                  style: { fill: hues.debit },
                },
                {
                  type: "text",
                  style: {
                    text: `Debits  UGX ${debTot.toLocaleString()}`,
                    x: debEndX - 4,
                    y: debBoxY + 5,
                    textAlign: "right",
                    textVerticalAlign: "middle",
                    fontSize: 11,
                    fontWeight: 700,
                    fill: hues.debit,
                  },
                },
                // Credits leader + callout
                {
                  type: "polyline",
                  shape: { points: [[pCred[0], pCred[1]], [pCred[0] + 8, credBoxY + 6], [credStartX, credBoxY + 6]] },
                  style: { fill: "none", stroke: hues.credit, lineWidth: 1.1 },
                },
                {
                  type: "circle",
                  shape: { cx: pCred[0], cy: pCred[1], r: 3.2 },
                  style: { fill: hues.credit },
                },
                {
                  type: "text",
                  style: {
                    text: `Credits  UGX ${credTot.toLocaleString()}`,
                    x: credStartX + 4,
                    y: credBoxY + 5,
                    textAlign: "left",
                    textVerticalAlign: "middle",
                    fontSize: 11,
                    fontWeight: 700,
                    fill: hues.credit,
                  },
                },
              ],
            };
          },
          data: [0],
        },
      ],
    };
  }, [timeSteps, debits, credits, debitCounts, creditCounts, stepUnit, peakDebIdx, peakCredIdx, maxY, debTot, credTot, hues]);

  if (loading) {
    return <div className="empty-state" role="status">Loading…</div>;
  }
  if (!timeSteps.length || (debTot <= 0 && credTot <= 0)) {
    return <div className="empty-state">No bank ledger data in this selection</div>;
  }

  return (
    <div className="ov-humps-wrap">
      <div className={className}>
        <EChartCard title="" loading={false} isEmpty={false} option={option} />
      </div>
      <div className="ov-humps-legend" aria-label="Bank ledger totals and balance">
        <span className="ov-humps-chip">
          <span className="ov-pill-dot" style={{ backgroundColor: hues.debit }} />
          <span>Debits UGX <strong>{debTot.toLocaleString()}</strong> ({debTx} transactions)</span>
        </span>
        <span className="ov-humps-chip">
          <span className="ov-pill-dot" style={{ backgroundColor: hues.credit }} />
          <span>Credits UGX <strong>{credTot.toLocaleString()}</strong> ({credTx} transactions)</span>
        </span>
        <span className={`ov-bal-chip${balanced ? "" : " is-warn"}`}>
          {balanced ? "Debits = Credits, balanced" : `Difference UGX ${diffUgx.toLocaleString()}`}
        </span>
      </div>
    </div>
  );
}
