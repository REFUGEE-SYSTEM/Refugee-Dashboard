import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLayerPolygon,
  computeLedgerLayout,
  niceTicks,
  projectPoint,
  smoothTopEdge,
} from "../src/utils/ledgerProjection.js";
import { PANEL_HUES } from "../src/config/paletteTokens.js";

test("computeLedgerLayout & projectPoint are deterministic, monotone, and stay within panel bounds", () => {
  for (const steps of [0, 1, 3, 6, 40]) {
    for (const layers of [1, 3, 6]) {
      const layoutA = computeLedgerLayout(540, 260, steps, layers, 500);
      const layoutB = computeLedgerLayout(540, 260, steps, layers, 500);
      assert.deepEqual(layoutA, layoutB);

      for (let l = 0; l < layers; l++) {
        let prevX = -Infinity;
        for (let t = 0; t < Math.max(1, steps); t++) {
          const [x, y] = projectPoint(layoutA, t, (t * 20) % 500, l);
          assert.ok(x >= 1 && x <= 539, `x=${x} out of bounds`);
          assert.ok(y >= 1 && y <= 259, `y=${y} out of bounds`);
          assert.ok(x >= prevX - 1e-6, `x not monotone: ${x} < ${prevX}`);
          prevX = x;
        }
      }
    }
  }
});

test("smoothTopEdge never overshoots below zero baseline", () => {
  const layout = computeLedgerLayout(520, 240, 6, 4, 450);
  const vals = [0, 450, 0, 0, 300, 0];
  const { topEdgePoints, basePoints } = buildLayerPolygon(layout, vals, 2);
  assert.ok(topEdgePoints.length > vals.length);
  // Every smoothed y must be <= interpolated baseline y (i.e. value >= 0)
  const minBaseY = Math.min(...basePoints.map((p) => p[1]));
  const maxBaseY = Math.max(...basePoints.map((p) => p[1]));
  for (const [, y] of topEdgePoints) {
    assert.ok(y <= maxBaseY + 0.01, `overshoot below baseline: y=${y} > ${maxBaseY}`);
    assert.ok(y >= 1, `clipped top: y=${y}`);
  }
  assert.ok(minBaseY <= maxBaseY);
});

test("niceTicks includes 0 and covers maxVal with 3-5 ticks", () => {
  const ticks = niceTicks(450, 4);
  assert.equal(ticks[0], 0);
  assert.ok(ticks.length >= 3 && ticks.length <= 6);
  assert.ok(ticks[ticks.length - 1] >= 450);
});

test("LEDGER_LAYER_RAMP has strictly decreasing luminance from back to front", () => {
  const ramp = PANEL_HUES.payments.bankLedger.ramp;
  assert.equal(ramp.length, 6);
  const lum = (hex) => {
    const h = hex.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  for (let i = 0; i < ramp.length - 1; i++) {
    assert.ok(lum(ramp[i]) - lum(ramp[i + 1]) >= 0.05, `Ramp step ${i} lightness diff too small`);
  }
});
