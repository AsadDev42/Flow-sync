import { execSync } from "child_process";
import fs from "fs";
try {
  const output = execSync("npx tsc --noEmit", { encoding: "utf8" });
  fs.writeFileSync("tsc_output.txt", output);
} catch (e) {
  fs.writeFileSync("tsc_output.txt", e.stdout ? e.stdout.toString() : e.toString());
}