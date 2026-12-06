import { execSync } from "child_process";
try {
  console.log("Running build...");
  execSync("npm run build", { stdio: "inherit" });
  console.log("Build successful");
} catch (error) {
  console.error("Build failed");
}