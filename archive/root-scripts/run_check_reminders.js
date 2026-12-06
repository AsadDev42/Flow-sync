import { execSync } from 'child_process';
try {
  console.log(execSync('node check_reminders.js').toString());
} catch (e) {
  console.log(e.stdout?.toString());
  console.log(e.stderr?.toString());
}