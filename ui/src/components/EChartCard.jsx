import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";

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
    chart.setOption(
      {
        animation: !reduceMotion,
        animationDuration: reduceMotion ? 0 : 300,
        animationDurationUpdate: reduceMotion ? 0 : 300,
        ...option,
      },
      true
    );

    let rafId = null;
    let endTimer = null;
    const scheduleResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => chart.resize());
      if (endTimer) clearTimeout(endTimer);
      endTimer = setTimeout(() => chart.resize(), 220);
    };

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(scheduleResize);
      ro.observe(containerRef.current);
    }
    window.addEventListener("resize", scheduleResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (endTimer) clearTimeout(endTimer);
      if (ro) ro.disconnect();
      window.removeEventListener("resize", scheduleResize);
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
