import { execSync } from 'child_process';
try {
  console.log(execSync('node run_tsc_dash.js', { encoding: 'utf8' }));
} catch (e) {
  console.log(e.stdout);
}