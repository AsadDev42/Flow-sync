/** GitHub Pages has no rewrite support. Keep existing # links working there. */
export const isPagesDemo = import.meta.env.VITE_PAGES_DEMO === "true";

export function appUrl(path: `/${string}`) {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin);
  return (isPagesDemo || window.location.hash.startsWith("#/")) ? new URL(`#${path}`, base).href : new URL(path, base).href;
}

export function currentAppPath() {
  return (isPagesDemo || window.location.hash.startsWith("#/"))
    ? window.location.hash.slice(1).split("?")[0] || "/"
    : window.location.pathname;
}

