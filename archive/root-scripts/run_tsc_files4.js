import { execSync } from 'child_process';
try {
  console.log(execSync('node run_tsc_files3.js').toString());
} catch (e) {
  console.log(e.stdout.toString());
}
