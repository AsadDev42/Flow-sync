import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyPagesArtifact } from "./verify-pages-artifact.mjs";

const SHA = "b1c8721994df332953b323245f006f0e99396046";
const standard = '<head><script type="module" src="/Flow-sync/assets/app.js"></script><link rel="stylesheet" href="/Flow-sync/assets/app.css"></head>';

function fixture(run, html = standard, fallback = html) {
  const dir = mkdtempSync(join(tmpdir(), "pages-gate-"));
  try {
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "index.html"), html);
    writeFileSync(join(dir, "404.html"), fallback);
    writeFileSync(join(dir, "assets", "app.js"), "/* fixture */");
    writeFileSync(join(dir, "assets", "app.css"), "/* fixture */");
    writeFileSync(join(dir, "version.json"), '{"release":"combined","baseCommit":"previous"}');
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("verifies the artifact and stamps its exact published commit", () => {
  fixture((dir) => {
    verifyPagesArtifact(dir, "Flow-sync", SHA);
    const html = readFileSync(join(dir, "index.html"), "utf8");
    assert.ok(html.includes(`name="flowsync-pages-release" content="${SHA}"`));
    assert.equal(readFileSync(join(dir, "404.html"), "utf8"), html);
    verifyPagesArtifact(dir, "Flow-sync", SHA);
    assert.equal(readFileSync(join(dir, "index.html"), "utf8"), html);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "version.json"), "utf8")), {
      release: "combined", baseCommit: "previous", commit: SHA, target: "pages-demo",
    });
  });
});

test("rejects wrong base, stale 404, missing chunks, and short SHAs", () => {
  fixture((dir) => assert.throws(() => verifyPagesArtifact(dir, "Other", SHA), /repository base/));
  fixture((dir) => assert.throws(() => verifyPagesArtifact(dir, "Flow-sync", SHA), /404.html/), standard, "<html/>");
  fixture((dir) => assert.throws(() => verifyPagesArtifact(dir, "Flow-sync", SHA), /missing/), standard.replace("app.css", "missing.css"));
  fixture((dir) => assert.throws(() => verifyPagesArtifact(dir, "Flow-sync", "b1c8721"), /40-character/));
});
