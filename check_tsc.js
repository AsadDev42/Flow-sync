import { execSync } from "child_process";

try {
  execSync("npx tsc --noEmit", { stdio: "inherit" });
  console.log("TSC passed");
} catch (e) {
  console.log("TSC failed");
}