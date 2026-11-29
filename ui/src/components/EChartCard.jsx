import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";

export default function EChartCard({ title, option, loading, isEmpty, wide = false, emptyText = "No aggregate data for current filters" }) {
  const boxRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    if (!boxRef.current || loading || isEmpty || !option) {
      return;
    }
    const instance = echarts.init(boxRef.current);
    chartRef.current = instance;
    instance.setOption(option, true);
    const onResize = () => instance.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      instance.dispose();
      chartRef.current = null;
    };
  }, [option, loading, isEmpty]);

  return (
    <section className={`card ${wide ? "card-wide" : ""}`}>
      <h3>{title}</h3>
      {loading ? (
        <div className="empty-state" role="status">Loading chart...</div>
      ) : isEmpty ? (
        <div className="empty-state">{emptyText}</div>
      ) : (
        <div ref={boxRef} className="chart-box" aria-label={title} />
      )}
    </section>
  );
}
