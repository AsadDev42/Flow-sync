import { execSync } from 'child_process';
try {
  const out = execSync('npm run build', { encoding: 'utf-8' });
  console.log(out);
} catch (e) {
  console.log(e.stdout);
  console.log(e.stderr);
}