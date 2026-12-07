import { isPagesDemo } from "./appRouting";

const revisionPattern = /^[0-9a-f]{40}$/;
const recoveryParam = "flow_release";
const attemptKey = "flowsync.pages.releaseRecovery";
const moduleLoadError =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css for/i;

/** The same-origin Pages manifest must positively identify a different release. */
export function nextPagesRelease(error: unknown, currentRevision: string, manifest: unknown): string | undefined {
  if (!(error instanceof Error) || !moduleLoadError.test(error.message) || !revisionPattern.test(currentRevision)) return;
  if (!manifest || typeof manifest !== "object") return;
  const { commit, target } = manifest as { commit?: unknown; target?: unknown };
  if (target === "pages-demo" && typeof commit === "string" && revisionPattern.test(commit) && commit !== currentRevision) return commit;
}

export function recoverStalePagesRelease(error: unknown): () => void {
  const currentRevision = document.querySelector<HTMLMetaElement>('meta[name="flowsync-pages-release"]')?.content ?? "";
  if (!isPagesDemo || !revisionPattern.test(currentRevision) ||
      !(error instanceof Error) || !moduleLoadError.test(error.message)) return () => {};

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  const failedUrl = window.location.href;
  const manifestUrl = new URL("version.json", new URL(import.meta.env.BASE_URL, window.location.origin));
  manifestUrl.searchParams.set("check", String(Date.now()));

  void (async () => {
    try {
      const response = await fetch(manifestUrl, { cache: "no-store", redirect: "error", signal: controller.signal });
      if (!response.ok) return;
      const next = nextPagesRelease(error, currentRevision, await response.json());
      if (!next || controller.signal.aborted || window.location.href !== failedUrl) return;
      const retry = new URL(failedUrl);
      // One replacement per release pair, even if HTML or an asset is still cached.
      const attempt = currentRevision + ":" + next;
      if (retry.searchParams.get(recoveryParam) === next || sessionStorage.getItem(attemptKey) === attempt) return;
      sessionStorage.setItem(attemptKey, attempt);
      retry.searchParams.set(recoveryParam, next);
      window.location.replace(retry.href);
    } catch {
      // Offline, unavailable manifest/storage, and navigation cancellation all
      // leave the manual reload controls in place. Never clear workspace data.
    } finally {
      window.clearTimeout(timeout);
    }
  })();

  return () => {
    window.clearTimeout(timeout);
    controller.abort();
  };
}
