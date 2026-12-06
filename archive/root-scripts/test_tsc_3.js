import { execSync } from 'child_process';
try {
  execSync('npx tsc --noEmit', { stdio: 'inherit' });
  console.log("TypeScript compilation passed!");
} catch (e) {
  console.error("TypeScript compilation failed.");
  process.exit(1);
}