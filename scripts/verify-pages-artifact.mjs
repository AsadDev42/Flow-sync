import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

/** Guard the public static artifact, not Firebase or its Cloud Functions. */
export function verifyPagesArtifact(directory, repository, commit) {
  if (!/^[A-Za-z0-9_.-]+$/.test(repository ?? "") || repository === "." || repository === "..") {
    throw new Error("Pass the expected GitHub repository name");
  }
  if (!/^[a-f0-9]{40}$/.test(commit ?? "")) throw new Error("Pass the exact 40-character checkout SHA");
  const root = realpathSync(directory);
  const index = readFileSync(resolve(root, "index.html"), "utf8");
  const fallback = readFileSync(resolve(root, "404.html"), "utf8");
  if (fallback !== index) throw new Error("404.html must include the same SPA entry as index.html");

  const prefix = "/" + repository + "/";
  const scripts = Array.from(index.matchAll(/<script\b([^>]*)>/gi))
    .map((match) => match[1])
    .filter((attributes) => /\btype=["']module["']/i.test(attributes))
    .map((attributes) => attributes.match(/\bsrc=["']([^"']+)["']/i)?.[1]);
  if (!scripts.length || scripts.some((src) => !src)) throw new Error("Expected a built Vite module script");
  const assetLinks = Array.from(index.matchAll(/<link\b([^>]*)>/gi))
    .map((match) => match[1])
    .filter((attributes) => /\brel=["'](?:stylesheet|modulepreload)["']/i.test(attributes))
    .map((attributes) => attributes.match(/\bhref=["']([^"']+)["']/i)?.[1]);
  for (const asset of [...scripts, ...assetLinks]) {
    if (!asset?.startsWith(prefix + "assets/") || asset.includes("?") || asset.includes("#")) {
      throw new Error("Entrypoint asset is not relative to the expected Pages repository base: " + asset);
    }
    const builtFile = resolve(root, asset.slice(prefix.length));
    const pathFromRoot = relative(root, builtFile).split(sep).join("/");
    if (!pathFromRoot.startsWith("assets/") || !existsSync(builtFile) || !statSync(builtFile).isFile()) {
      throw new Error("Entrypoint asset is missing from the Pages artifact: " + asset);
    }
  }

  // Keep historical source notes, but stamp the actual published checkout
  // on the generated artifact. Never stamp environment configuration.
  const versionPath = resolve(root, "version.json");
  const metadata = JSON.parse(readFileSync(versionPath, "utf8"));
  if (metadata === null || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new Error("version.json must be an object");
  }
  // Stamp the HTML document that actually loaded the assets. Do not include
  // the commit in JS: otherwise unchanged route bundles may get new hashes.
  const releaseMeta = `<meta name="flowsync-pages-release" content="${commit}" />`;
  const oldReleaseMeta = /<meta name="flowsync-pages-release" content="[a-f0-9]{40}"\s*\/>/;
  const stamped = oldReleaseMeta.test(index)
    ? index.replace(oldReleaseMeta, releaseMeta)
    : index.replace(/<\/head>/i, `  ${releaseMeta}\n  </head>`);
  if (!stamped.includes(releaseMeta)) throw new Error("Expected a head element to stamp the Pages release");
  writeFileSync(resolve(root, "index.html"), stamped);
  writeFileSync(resolve(root, "404.html"), stamped);
  writeFileSync(versionPath, JSON.stringify({ ...metadata, commit, target: "pages-demo" }, null, 2) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory = "dist", repository, commit] = process.argv.slice(2);
  verifyPagesArtifact(directory, repository, commit);
  console.log("Pages paths, assets, SPA fallback, and commit stamp verified:", commit);
}
