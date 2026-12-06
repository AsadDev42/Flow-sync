import { execSync } from 'child_process';
try {
  console.log(execSync('node check_ai.js').toString());
} catch (e) {
  console.error(e.stdout?.toString());
  console.error(e.stderr?.toString());
}