import { execSync } from 'child_process';
try {
  const out = execSync('npx tsc --noEmit').toString();
  console.log(out);
} catch (e) {
  console.log(e.stdout.toString());
}