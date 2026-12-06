import { execSync } from "child_process";
try {
  execSync("npx tsc --noEmit", { stdio: "inherit" });
  console.log("TS check passed");
} catch (error) {
  console.error("TS check failed");
}