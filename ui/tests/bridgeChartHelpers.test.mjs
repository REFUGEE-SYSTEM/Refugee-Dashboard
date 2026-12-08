import test from "node:test";
import assert from "node:assert/strict";
import {
  ARROW_BAR_RAMP,
  buildCycleCylinderData,
  buildKitBoxRows,
  buildPeopleHoneycombData,
  buildWarehouseArrowData,
  DASHBOARD_THEME_COLORS,
  honeycombNumberFontSize,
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

const ALLOWED_THEME_HEXES = new Set([
  ...Object.values(DASHBOARD_THEME_COLORS).map((c) => c.toLowerCase()),
  "#ffffff",
  "#ca8a04",
  "#93c5fd",
]);

test("honeycomb has exactly 6 hexagons with exact counts, percentages, dropped styling, and theme colours", () => {
  const hc = buildPeopleHoneycombData(292, 88, 44, 44);
  assert.equal(hc.hexagons.length, 6);
  const byKey = Object.fromEntries(hc.hexagons.map((h) => [h.key, h]));
  assert.equal(byKey.on_list.count, 292);
  assert.equal(byKey.on_list.pct, 100);
  assert.equal(byKey.not_entitled.count, 204);
  assert.equal(byKey.not_entitled.pct, 69.9);
  assert.equal(byKey.entitled.count, 88);
  assert.equal(byKey.entitled.pct, 30.1);
  assert.equal(byKey.with_account.count, 44);
  assert.equal(byKey.with_account.pct, 15.1);
  assert.equal(byKey.no_account.count, 44);
  assert.equal(byKey.no_account.pct, 15.1);
  assert.equal(byKey.paid.count, 44);
  assert.equal(byKey.paid.pct, 15.1);

  assert.equal(byKey.not_entitled.dropped, true);
  assert.equal(byKey.no_account.dropped, true);
  assert.equal(byKey.on_list.dropped, false);
  assert.equal(byKey.paid.dropped, false);

  for (const h of hc.hexagons) {
    assert.ok(ALLOWED_THEME_HEXES.has(h.fill.toLowerCase()), `Unexpected fill ${h.fill}`);
    assert.ok(ALLOWED_THEME_HEXES.has(h.stroke.toLowerCase()), `Unexpected stroke ${h.stroke}`);
    assert.ok(ALLOWED_THEME_HEXES.has(h.textColor.toLowerCase()), `Unexpected textColor ${h.textColor}`);
  }

  const empty = buildPeopleHoneycombData(0, 0, 0, 0);
  assert.equal(empty.onList, 0);
});

test("honeycomb big-number font size shrinks gracefully for large numbers", () => {
  assert.equal(honeycombNumberFontSize(292), 18);
  assert.equal(honeycombNumberFontSize(12345), 15);
  assert.equal(honeycombNumberFontSize(12345678), 12.5);
  assert.equal(honeycombNumberFontSize(1234567890), 11);
});

test("3D cylinders show 50% of 22,000 UGX and default to most recent 8 of 24 synthetic cycles", () => {
  const base = [1, 2, 3, 4].map((n) => ({
    programme: "Cash",
    cycle_name: `Disbursement Cycle ${n}`,
    paid_ugx: 11000,
    unpaid_ugx: 11000,
  }));
  const c4 = buildCycleCylinderData(base);
  assert.equal(c4.items.length, 4);
  for (const it of c4.items) {
    assert.equal(it.paid + it.unpaid, 22000);
    assert.equal(it.paidPct, 50);
  }

  const synth24 = Array.from({ length: 24 }, (_, idx) => ({
    programme: idx % 2 === 0 ? "Cash" : "Emergency",
    cycle_name: `Disbursement Cycle ${idx + 1}`,
    paid_ugx: 11000,
    unpaid_ugx: 11000,
  }));
  const c24 = buildCycleCylinderData(synth24);
  assert.equal(c24.items.length, 24);
  assert.equal(c24.defaultStart, 16);
  assert.equal(c24.visibleCount, 8);
});

test("arrow bars total 98 (37, 31, 30), match agency splits, and use Phase 0 navy-blue theme ramp", () => {
  const res = buildWarehouseArrowData(SAMPLE_WH, SAMPLE_LINKS);
  assert.equal(res.grandTotal, 98);
  assert.deepEqual(
    res.items.map((i) => i.kits),
    [37, 31, 30]
  );
  assert.equal(res.items[0].agencySummary, "WFP 19 · OPM 10 · URCS 8");
  assert.equal(res.items[1].agencySummary, "OPM 14 · UNHCR 11 · URCS 4 · WFP 2");
  assert.equal(res.items[2].agencySummary, "UNHCR 18 · URCS 12");
  for (const r of ARROW_BAR_RAMP) {
    assert.ok(ALLOWED_THEME_HEXES.has(r.top.toLowerCase()));
    assert.ok(ALLOWED_THEME_HEXES.has(r.bottom.toLowerCase()));
    assert.ok(ALLOWED_THEME_HEXES.has(r.pill.toLowerCase()));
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

test("other charts keep distinct colour families while the 3 revised charts share the Phase 0 theme palette", () => {
  // Stage 5 Revision 5 intentionally unifies the 3 revised charts (honeycomb, 3D cylinders, arrow bars)
  // onto the dashboard's own Phase 0 theme palette (navy, royal blue, flag gold, flag red, charcoal, sky blue),
  // while every other chart in each view retains its own distinct colour family.
  for (const view of Object.values(VIEW_COLOUR_FAMILIES)) {
    const families = Object.values(view);
    assert.equal(new Set(families).size, families.length);
  }
});
