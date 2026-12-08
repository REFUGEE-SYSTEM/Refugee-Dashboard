export function fmtCell(cell) {
  if (!cell) return "0";
  if (cell.suppressed) return `<${cell.threshold}`;
  const v = cell.value ?? 0;
  return typeof v === "number" ? v.toLocaleString() : String(v);
}

export function fmtPct(cell, total) {
  if (!cell || cell.suppressed || !total) return "0.0%";
  const v = cell.value ?? 0;
  return `${((v / total) * 100).toFixed(1)}%`;
}

export function pctNum(cell, total) {
  if (!cell || cell.suppressed || !total) return 0;
  return Number((((cell.value ?? 0) / total) * 100).toFixed(1));
}

export function isSmallGroup(cell) {
  return Boolean(cell && cell.suppressed);
}

export function buildQuery(params) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.set(k, v);
  });
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
  return res.json();
}

export function formatTimeHHMM(date) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

const _MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatTimeIST(date) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
    return `${parts} IST`;
  } catch {
    return `${formatTimeHHMM(date)} IST`;
  }
}

export function formatDateIST(isoDateStr, includeYear = true) {
  if (!isoDateStr) return "Not available";
  const m = String(isoDateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoDateStr);
  const year = m[1];
  const mon = _MONTHS_SHORT[Math.max(0, Math.min(11, Number(m[2]) - 1))];
  const day = String(Number(m[3]));
  return includeYear ? `${day} ${mon} ${year}` : `${day} ${mon}`;
}

export function formatDateTimeBucketIST(ts, includeYear = false) {
  if (!ts) return "";
  const m = String(ts).match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/);
  if (m) {
    const datePart = formatDateIST(`${m[1]}-${m[2]}-${m[3]}`, includeYear);
    return `${datePart}, ${m[4]} IST`;
  }
  return formatDateIST(ts, includeYear);
}

export function formatDurationSeconds(sec) {
  if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return "—";
  const total = Math.max(0, Math.round(Number(sec)));
  if (total < 60) return `${total} s`;
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return rem === 0 ? `${mins} min` : `${mins} min ${rem} s`;
}
