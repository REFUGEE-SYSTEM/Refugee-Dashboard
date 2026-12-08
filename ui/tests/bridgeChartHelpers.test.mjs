import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAgencyDotPlotData,
  buildKitBoxRows,
  DOT_PLOT_COLORS,
  VIOLET_SHADES,
  VIEW_COLOUR_FAMILIES,
} from "../src/utils/bridgeChartHelpers.js";

const SAMPLE_WH = [
  { label: "WH NAKIVALE 001", kits: 37 },
  { label: "WH BIDIBIDI 001", kits: 31 },
  { label: "WH KAMPALA 001", kits: 30 },
];

const SAMPLE_AG = [
  { label: "AG UNHCR UG 001", kits: 29 },
  { label: "AG OPM UG 001", kits: 24 },
  { label: "AG URCS UG 001", kits: 24 },
  { label: "AG WFP UG 001", kits: 21 },
];

const SAMPLE_LINKS = [
  { source: "Warehouse: WH NAKIVALE 001", target: "Agency: AG OPM UG 001", value: 10 },
  { source: "Warehouse: WH NAKIVALE 001", target: "Agency: AG URCS UG 001", value: 8 },
  { source: "Warehouse: WH NAKIVALE 001", target: "Agency: AG WFP UG 001", value: 19 },
  { source: "Warehouse: WH BIDIBIDI 001", target: "Agency: AG UNHCR UG 001", value: 11 },
  { source: "Warehouse: WH BIDIBIDI 001", target: "Agency: AG OPM UG 001", value: 14 },
  { source: "Warehouse: WH BIDIBIDI 001", target: "Agency: AG URCS UG 001", value: 4 },
  { source: "Warehouse: WH BIDIBIDI 001", target: "Agency: AG WFP UG 001", value: 2 },
  { source: "Warehouse: WH KAMPALA 001", target: "Agency: AG UNHCR UG 001", value: 18 },
  { source: "Warehouse: WH KAMPALA 001", target: "Agency: AG URCS UG 001", value: 12 },
];

test("dot plot values match warehouse-agency data, never overlap, and sum to 98", () => {
  const res = buildAgencyDotPlotData(SAMPLE_WH, SAMPLE_AG, SAMPLE_LINKS);
  assert.deepEqual(res.whNames, ["WH NAKIVALE 001", "WH BIDIBIDI 001", "WH KAMPALA 001"]);
  assert.deepEqual(res.whTotals, [37, 31, 30]);

  const lookup = {};
  let grandTotal = 0;
  const xCoordsByWh = new Map();
  for (const s of res.series) {
    for (const pt of s.points) {
      lookup[`${pt.warehouse}|${pt.agency}`] = pt.kits;
      grandTotal += pt.kits;
      const arr = xCoordsByWh.get(pt.warehouse) || [];
      arr.push(pt.value[0]);
      xCoordsByWh.set(pt.warehouse, arr);
    }
  }
  assert.equal(grandTotal, 98);
  assert.equal(lookup["WH NAKIVALE 001|AG OPM UG 001"], 10);
  assert.equal(lookup["WH NAKIVALE 001|AG URCS UG 001"], 8);
  assert.equal(lookup["WH NAKIVALE 001|AG WFP UG 001"], 19);
  assert.equal(lookup["WH BIDIBIDI 001|AG UNHCR UG 001"], 11);
  assert.equal(lookup["WH BIDIBIDI 001|AG OPM UG 001"], 14);
  assert.equal(lookup["WH BIDIBIDI 001|AG URCS UG 001"], 4);
  assert.equal(lookup["WH BIDIBIDI 001|AG WFP UG 001"], 2);
  assert.equal(lookup["WH KAMPALA 001|AG UNHCR UG 001"], 18);
  assert.equal(lookup["WH KAMPALA 001|AG URCS UG 001"], 12);

  // Zero overlap within any warehouse
  for (const [, xs] of xCoordsByWh) {
    assert.equal(new Set(xs).size, xs.length);
  }
});

test("dot plot colour & shape map is stable when adding a 5th agency and avoids reserved hues", () => {
  const r4 = buildAgencyDotPlotData(SAMPLE_WH, SAMPLE_AG, SAMPLE_LINKS);
  const ag5 = [...SAMPLE_AG, { label: "AG UNICEF UG 001", kits: 5 }];
  const r5 = buildAgencyDotPlotData(SAMPLE_WH, ag5, SAMPLE_LINKS);

  for (let i = 0; i < 4; i++) {
    assert.equal(r5.series[i].shape, r4.series[i].shape);
    assert.equal(r5.series[i].color, r4.series[i].color);
  }
  assert.notEqual(r5.series[4].shape, r5.series[0].shape);

  // Reserved hues (blue #2563EB/#0284C7, violet #7C3AED/#6D28D9, magenta #BE185D/#EC4899, amber #D97706) must not appear
  for (const c of DOT_PLOT_COLORS) {
    assert.ok(!["#2563EB", "#0284C7", "#7C3AED", "#6D28D9", "#BE185D", "#EC4899", "#D97706"].includes(c));
  }
});

test("agency kit boxes sum to 98, cap longest row at <= 20 boxes, and use only violet shades", () => {
  const { kitsPerBox, rows } = buildKitBoxRows(SAMPLE_AG);
  assert.equal(kitsPerBox, 2);
  assert.equal(rows.reduce((s, r) => s + r.kits, 0), 98);
  for (const r of rows) {
    const totalBoxes = r.fullBoxes + (r.hasPartial ? 1 : 0);
    assert.ok(totalBoxes <= 20);
    assert.ok(VIOLET_SHADES.includes(r.color));
  }
});

test("no two charts in the same view use the same colour family", () => {
  for (const view of Object.values(VIEW_COLOUR_FAMILIES)) {
    const families = Object.values(view);
    assert.equal(new Set(families).size, families.length);
  }
});
