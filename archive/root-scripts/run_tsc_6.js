import { execSync } from 'child_process';
try {
  const out = execSync('node test_tsc_3.js', { encoding: 'utf8' });
  console.log(out);
} catch (e) {
  console.log(e.stdout);
  console.log(e.stderr);
}