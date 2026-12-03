/**
 * Pure 2.5D oblique projection & monotone Catmull-Rom smoothing for the Bank Ledger layered area chart.
 * Deterministic function of data and panel dimensions (no WebGL / echarts-gl required).
 */

export function computeLedgerLayout(width, height, numSteps, numLayers, maxVal) {
  const w = Math.max(160, Number(width) || 400);
  const h = Math.max(120, Number(height) || 240);
  const steps = Math.max(1, Number(numSteps) || 1);
  const layers = Math.max(1, Number(numLayers) || 1);
  const safeMax = Math.max(1, Number(maxVal) || 1);

  const padLeft = Math.round(Math.min(96, Math.max(46, w * 0.14)));
  const padRight = Math.round(Math.min(72, Math.max(54, w * 0.13)));
  const padTop = Math.round(Math.max(20, h * 0.1));
  const padBottom = Math.round(Math.max(36, h * 0.17));

  const availW = Math.max(60, w - padLeft - padRight);
  const availH = Math.max(48, h - padTop - padBottom);

  // Depth offset (back layers shift up & right)
  const depthSpanX = layers > 1 ? Math.min(availW * 0.2, (layers - 1) * 14) : 0;
  const depthSpanY = layers > 1 ? Math.min(availH * 0.24, (layers - 1) * 11) : 0;
  const dxL = layers > 1 ? depthSpanX / (layers - 1) : 0;
  const dyL = layers > 1 ? -depthSpanY / (layers - 1) : 0;

  // Front time axis tilts gently up & right
  const timeSpanX = Math.max(30, availW - depthSpanX);
  const timeSpanY = Math.min(availH * 0.24, Math.max(18, timeSpanX * 0.14));
  const dxT = steps > 1 ? timeSpanX / (steps - 1) : 0;
  const dyT = steps > 1 ? -timeSpanY / (steps - 1) : 0;

  const maxChartHeight = Math.max(24, availH - depthSpanY - timeSpanY);
  const hScale = maxChartHeight / safeMax;

  const originX = padLeft;
  const originY = h - padBottom;

  return {
    width: w,
    height: h,
    numSteps: steps,
    numLayers: layers,
    maxVal: safeMax,
    originX,
    originY,
    dxT,
    dyT,
    dxL,
    dyL,
    hScale,
    timeSpanX,
    timeSpanY,
  };
}

export function projectPoint(layout, timeIdx, value, layerIdx) {
  const t = Math.max(0, Math.min(layout.numSteps - 1, timeIdx));
  const l = Math.max(0, Math.min(layout.numLayers - 1, layerIdx));
  const depth = layout.numLayers - 1 - l;
  const v = Math.max(0, Number(value) || 0);
  const rawX =
    layout.numSteps === 1
      ? layout.originX + layout.timeSpanX * 0.5 + depth * layout.dxL
      : layout.originX + t * layout.dxT + depth * layout.dxL;
  const rawY =
    layout.numSteps === 1
      ? layout.originY - layout.timeSpanY * 0.5 + depth * layout.dyL - v * layout.hScale
      : layout.originY + t * layout.dyT + depth * layout.dyL - v * layout.hScale;
  return [
    Math.max(1, Math.min(layout.width - 1, rawX)),
    Math.max(1, Math.min(layout.height - 1, rawY)),
  ];
}

/**
 * Smooth curve through [x, y] points using Catmull-Rom clamped so y never overshoots below baselineY[i].
 * In screen coordinates, smaller y = higher value, so y <= baselineY ensures no negative overshoot.
 */
export function smoothTopEdge(points, baselinePoints, samplesPerSeg = 6) {
  if (!points || points.length === 0) return [];
  if (points.length === 1) {
    const [x, y] = points[0];
    return [[Math.max(1, x - 14), y], [x + 14, y]];
  }
  if (points.length === 2) {
    return points.slice();
  }
  const out = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(n - 1, i + 2)];
    const b1 = baselinePoints[i][1];
    const b2 = baselinePoints[i + 1][1];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      let y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      const baseY = b1 + (b2 - b1) * t;
      const minTop = Math.min(p1[1], p2[1]) - Math.abs(p1[1] - p2[1]) * 0.15;
      y = Math.min(baseY, Math.max(1, minTop, y));
      out.push([x, y]);
    }
  }
  out.push(points[n - 1]);
  return out;
}

export function buildLayerPolygon(layout, values, layerIdx) {
  const n = layout.numSteps;
  const basePts = [];
  const topPts = [];
  for (let i = 0; i < n; i++) {
    basePts.push(projectPoint(layout, i, 0, layerIdx));
    topPts.push(projectPoint(layout, i, values[i] || 0, layerIdx));
  }
  const smoothTop = smoothTopEdge(topPts, basePts, 6);
  const polygonPoints =
    n === 1
      ? [
          [smoothTop[0][0], smoothTop[0][1]],
          [smoothTop[1][0], smoothTop[1][1]],
          [basePts[0][0] + 14, basePts[0][1]],
          [Math.max(1, basePts[0][0] - 14), basePts[0][1]],
        ]
      : [...smoothTop, basePts[n - 1], basePts[0]];
  return {
    topEdgePoints: smoothTop,
    polygonPoints,
    basePoints: basePts,
  };
}

export function niceTicks(maxVal, targetCount = 4) {
  const m = Math.max(1, Number(maxVal) || 1);
  const rawStep = m / Math.max(2, targetCount - 1);
  const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const norm = rawStep / pow10;
  let niceNorm = 1;
  if (norm > 5) niceNorm = 10;
  else if (norm > 2) niceNorm = 5;
  else if (norm > 1) niceNorm = 2;
  const step = niceNorm * pow10;
  const ticks = [0];
  let cur = step;
  while (cur < m && ticks.length < 5) {
    ticks.push(Math.round(cur));
    cur += step;
  }
  if (ticks[ticks.length - 1] < m) {
    ticks.push(Math.ceil(m / step) * step);
  }
  return ticks;
}
