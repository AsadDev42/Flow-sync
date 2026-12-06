import { execSync } from 'child_process';
try {
  console.log(execSync('npx tsc --noEmit').toString());
} catch (e) {
  console.error(e.stdout?.toString());
  console.error(e.stderr?.toString());
}