import test from "node:test";
import assert from "node:assert/strict";
import {
  ARROW_BAR_RAMP,
  buildCycleCylinderData,
  buildKitBoxRows,
  buildPeopleWaffleData,
  buildWarehouseArrowData,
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

test("people waffle squares add up (44 + 44 + 204 = 292) at 1 square = 1 person", () => {
  const w = buildPeopleWaffleData(292, 88, 44, 44);
  assert.equal(w.peoplePerSquare, 1);
  assert.equal(w.squares.length, 292);
  const byGroup = Object.fromEntries(w.groups.map((g) => [g.key, g.count]));
  assert.equal(byGroup.paid, 44);
  assert.equal(byGroup.no_account, 44);
  assert.equal(byGroup.not_entitled, 204);
  assert.equal(byGroup.paid + byGroup.no_account + byGroup.not_entitled, 292);
  // Rose/coral/slate palette only
  assert.deepEqual(
    w.groups.map((g) => g.color),
    ["#BE123C", "#FB7185", "#CBD5E1"]
  );
});

test("people waffle auto-scales for 5,000 people and marks partial squares", () => {
  const w = buildPeopleWaffleData(5000, 1234, 615, 615);
  assert.ok(w.peoplePerSquare >= 15);
  assert.ok(w.squares.length <= 400);
  const partials = w.squares.filter((s) => s.partial);
  assert.ok(partials.length >= 1);
  const empty = buildPeopleWaffleData(0, 0, 0, 0);
  assert.equal(empty.squares.length, 0);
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
  assert.equal(c4.defaultStart, 0);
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
  assert.equal(c24.multiProgramme, true);
  assert.equal(c24.defaultStart, 16);
  assert.equal(c24.visibleCount, 8);
  assert.equal(c24.items[0].shortCycle, "Cycle 1");
  assert.equal(c24.items[23].shortCycle, "Cycle 24");
});

test("arrow bars total 98 (37, 31, 30), match agency splits, and use green-to-teal ramp", () => {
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
    assert.ok(!["#2563EB", "#7C3AED", "#BE185D", "#D97706"].includes(r.top));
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
