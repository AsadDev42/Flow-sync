import { execSync } from 'child_process';
try {
  console.log(execSync('node exec_reminders.js').toString());
} catch (e) {}