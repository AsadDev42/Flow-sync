import { execSync } from 'child_process';
try {
  console.log(execSync('node run_tsc.js', { encoding: 'utf8' }));
} catch (e) {
  console.log(e.stdout);
}