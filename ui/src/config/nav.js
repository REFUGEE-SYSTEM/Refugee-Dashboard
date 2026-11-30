function defaultHostUrl(port, path = "") {
  if (typeof window === "undefined") return path || "/";
  return `${window.location.protocol}//${window.location.hostname}:${port}${path}`;
}

export const NAV_URLS = {
  home: import.meta.env.VITE_OVERVIEW_URL || "/overview",
  individuals: import.meta.env.VITE_REGISTRY_DASHBOARD_URL || "/",
  programmes: import.meta.env.VITE_PBMS_DASHBOARD_URL || defaultHostUrl(8482, "/"),
  payments: import.meta.env.VITE_PBMS_DASHBOARD_URL || defaultHostUrl(8482, "/"),
  portal: import.meta.env.VITE_PORTAL_URL || defaultHostUrl(5173, "/"),
};
