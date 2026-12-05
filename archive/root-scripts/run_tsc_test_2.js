import { execSync } from 'child_process';
import fs from 'fs';
try {
  const out = execSync('npx tsc --noEmit', { encoding: 'utf8' });
  fs.writeFileSync('tsc_out.txt', out);
} catch (e) {
  fs.writeFileSync('tsc_out.txt', e.stdout + '\n' + e.stderr);
}