import { execSync } from 'child_process';
try {
  console.log(execSync('node run_build_reminders.js').toString());
} catch (e) {
  console.log(e.stdout?.toString());
}