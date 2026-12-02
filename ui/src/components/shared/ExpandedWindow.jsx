import React, { useEffect, useRef } from "react";
import ExpandBtn from "./ExpandBtn.jsx";

export default function ExpandedWindow({
  panel,
  onClose,
  returnFocusRef,
}) {
  const modalRef = useRef(null);

  useEffect(() => {
    if (!panel) return;
    const prevFocused = returnFocusRef?.current || document.activeElement;
    const modalEl = modalRef.current;
    if (modalEl) {
      const firstBtn = modalEl.querySelector("button, [tabindex]:not([tabindex='-1'])");
      if (firstBtn) firstBtn.focus();
    }

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && modalEl) {
        const focusables = modalEl.querySelectorAll(
          'button:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        );
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (prevFocused && typeof prevFocused.focus === "function") {
        prevFocused.focus();
      }
    };
  }, [panel, onClose, returnFocusRef]);

  if (!panel) return null;

  return (
    <div
      className="ov-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Expanded chart view"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`ov-modal-card ${panel.isMap ? "is-map" : ""}`} ref={modalRef}>
        <div className="ov-modal-head">
          {panel.subtitle ? (
            <div className="ov-modal-title-group">
              <h3>{panel.title}</h3>
              <div className="ov-map-sub">{panel.subtitle}</div>
            </div>
          ) : (
            <h3>{panel.title}</h3>
          )}
          <ExpandBtn title={panel.title} expanded onClick={onClose} />
        </div>
        {panel.renderCustomBody ? (
          panel.renderCustomBody()
        ) : (
          <div className="ov-modal-body">
            {panel.renderChart && (
              <div className="ov-modal-chart-full">
                {panel.renderChart()}
              </div>
            )}
            {panel.rows && (
              <div className="ov-modal-table-wrap">
                <h4>Summary data</h4>
                <table className="ov-modal-table">
                  <thead>
                    <tr>
                      {panel.columns.map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {panel.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((cell, j) => (
                          <td key={j}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
