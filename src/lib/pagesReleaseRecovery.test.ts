import { describe, expect, it } from "vitest";
import { nextPagesRelease } from "./pagesReleaseRecovery";

const current = "a".repeat(40);
const newer = "b".repeat(40);
const manifest = { target: "pages-demo", commit: newer };

describe("Pages release recovery", () => {
  it.each([
    "Failed to fetch dynamically imported module: /Flow-sync/assets/Tasks-X.js",
    "error loading dynamically imported module: /Flow-sync/assets/Tasks-X.js",
    "Importing a module script failed.",
    "Unable to preload CSS for /Flow-sync/assets/Tasks-X.css",
  ])("recovers a verified deployment mismatch: %s", (message) => {
    expect(nextPagesRelease(new Error(message), current, manifest)).toBe(newer);
  });

  it("does not reload for a render or arbitrary network error", () => {
    expect(nextPagesRelease(new Error("Cannot read properties of undefined"), current, manifest)).toBeUndefined();
    expect(nextPagesRelease(new Error("Failed to fetch"), current, manifest)).toBeUndefined();
  });

  it("requires exact revisions and the Pages target", () => {
    const error = new Error("Importing a module script failed.");
    for (const candidate of [null, {}, { ...manifest, commit: current }, { ...manifest, commit: "latest" }, { ...manifest, target: "other" }]) {
      expect(nextPagesRelease(error, current, candidate)).toBeUndefined();
    }
    expect(nextPagesRelease(error, "", manifest)).toBeUndefined();
  });
});
