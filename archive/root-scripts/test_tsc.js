import { execSync } from "child_process";
try {
  execSync("npx tsc --noEmit", { stdio: "inherit" });
  console.log("TypeScript check passed");
} catch (e) {
  console.error("TypeScript check failed");
}