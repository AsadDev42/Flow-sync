import { execSync } from 'child_process';
try {
  console.log(execSync('node run_tsc_reminders.js').toString());
} catch (e) {}