import { execSync } from 'child_process';
try {
  console.log(execSync('node run_ai_check.js').toString());
} catch (e) {
  console.log(e.stdout?.toString());
  console.log(e.stderr?.toString());
}