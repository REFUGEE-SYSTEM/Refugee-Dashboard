/**
 * Shared ECharts tooltip defaults: render at document.body level above sidebar and modals,
 * with pointer-events disabled and viewport-safe positioning.
 */
export const TOOLTIP_EXTRA_CSS =
  "z-index: var(--z-tooltip, 2000); pointer-events: none; max-width: 280px; white-space: normal; " +
  "background: rgba(255, 255, 255, 0.98); border: 1px solid #d5e0ec; " +
  "box-shadow: 0 8px 24px rgba(15, 38, 66, 0.16); color: #173456; border-radius: 8px;";

export function viewportSafeTooltipPosition(point, _params, dom, _rect, size) {
  if (typeof window === "undefined") return [point[0] + 12, point[1] + 12];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const contentW = size?.contentSize?.[0] || dom?.offsetWidth || 160;
  const contentH = size?.contentSize?.[1] || dom?.offsetHeight || 48;
  const container = dom?.parentElement === document.body
    ? null
    : null;
  // Find chart canvas rect from event target or use container size offset
  const chartEl = size?.viewSize ? null : null;
  void container;
  void chartEl;
  // ECharts passes point relative to chart container; dom is appended to body with left/top
  // computed from container offset + returned [x, y]. Clamp within viewSize if available,
  // or offset left/up when near the right/bottom of the chart.
  const viewW = size?.viewSize?.[0] || vw;
  const viewH = size?.viewSize?.[1] || vh;
  let x = point[0] + 12;
  let y = point[1] + 12;
  if (x + contentW > viewW - 6) {
    x = Math.max(6, point[0] - contentW - 12);
  }
  if (y + contentH > viewH - 6) {
    y = Math.max(6, point[1] - contentH - 12);
  }
  return [x, y];
}

export function withBodyTooltip(tooltipOption) {
  if (!tooltipOption) return tooltipOption;
  return {
    ...tooltipOption,
    appendToBody: true,
    confine: false,
    position: tooltipOption.position || viewportSafeTooltipPosition,
    extraCssText: tooltipOption.extraCssText
      ? `${TOOLTIP_EXTRA_CSS} ${tooltipOption.extraCssText}`
      : TOOLTIP_EXTRA_CSS,
  };
}
