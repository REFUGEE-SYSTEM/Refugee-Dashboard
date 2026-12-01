function defaultHostUrl(port, path = "") {
  if (typeof window === "undefined") return path || "/";
  return `${window.location.protocol}//${window.location.hostname}:${port}${path}`;
}

export const NAV_URLS = {
  home: import.meta.env.VITE_OVERVIEW_URL || "/",
  registry: import.meta.env.VITE_REGISTRY_PORTAL_URL || "http://localhost:3150/en",
  newRegistration:
    import.meta.env.VITE_NEW_REGISTRATION_URL ||
    "http://localhost:3150/en/intake-form/refugee/new/c0000000-0000-0000-0000-000000000002",
  pbms: import.meta.env.VITE_PBMS_DASHBOARD_URL || defaultHostUrl(8482, "/"),
  portal: import.meta.env.VITE_PORTAL_URL || defaultHostUrl(5173, "/"),
};
