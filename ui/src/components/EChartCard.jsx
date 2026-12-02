import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { withBodyTooltip } from "../utils/tooltipConfig";

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function EChartCard({
  title,
  option,
  loading,
  isEmpty,
  emptyText = "No records match the selected filters.",
  headerAction = null,
  headerExtra = null,
  className = "",
}) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || loading || isEmpty) {
      if (chartRef.current) {
        chartRef.current.dispose();
        chartRef.current = null;
      }
      return;
    }

    const chart = echarts.init(containerRef.current);
    containerRef.current.__echarts_inst__ = chart;
    chartRef.current = chart;

    const reduceMotion = prefersReducedMotion();
    const mergedOption = {
      animation: !reduceMotion,
      animationDuration: reduceMotion ? 0 : 300,
      animationDurationUpdate: reduceMotion ? 0 : 300,
      ...option,
      ...(option?.tooltip ? { tooltip: withBodyTooltip(option.tooltip) } : {}),
    };
    chart.setOption(mergedOption, true);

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
    const onSidebarSettled = () => {
      doResize();
    };

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onResizeObserver);
      ro.observe(containerRef.current);
    }
    window.addEventListener("resize", doResize);
    window.addEventListener("ov:sidebar-settled", onSidebarSettled);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", doResize);
      window.removeEventListener("ov:sidebar-settled", onSidebarSettled);
      chart.dispose();
      chartRef.current = null;
    };
  }, [option, loading, isEmpty]);

  return (
    <section className={`card ov-card ${className}`.trim()}>
      {(title || headerAction || headerExtra) && (
        <div className="ov-card-head">
          {title ? <h3 title={title}>{title}</h3> : <span />}
          <div className="ov-card-head-right">
            {headerExtra}
            {headerAction}
          </div>
        </div>
      )}
      {loading ? (
        <div className="empty-state" role="status">Loading…</div>
      ) : isEmpty ? (
        <div className="empty-state">{emptyText}</div>
      ) : (
        <div ref={containerRef} className="chart-box" />
      )}
    </section>
  );
}
