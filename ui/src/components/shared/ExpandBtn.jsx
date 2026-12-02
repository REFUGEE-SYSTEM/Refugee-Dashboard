import React from "react";

export default function ExpandBtn({ title, expanded = false, onClick }) {
  const label = expanded ? `Collapse ${title}` : `Expand ${title}`;
  return (
    <button
      type="button"
      className="ov-expand-btn"
      title={expanded ? "Collapse" : "Expand"}
      aria-label={label}
      onClick={onClick}
    >
      {expanded ? (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M6 2v4H2V4.5h2.5V2H6Zm4 0h1.5v2.5H14V6h-4V2Zm-4 12H4.5v-2.5H2V10h4v4Zm4-4h4v1.5h-2.5V14H10v-4Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path fill="currentColor" d="M2 2h4v1.5H3.5V6H2V2Zm8 0h4v4h-1.5V3.5H10V2ZM2 10h1.5v2.5H6V14H2v-4Zm10.5 2.5V10H14v4h-4v-1.5h2.5Z" />
        </svg>
      )}
    </button>
  );
}
