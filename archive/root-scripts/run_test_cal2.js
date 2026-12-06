import { execSync } from 'child_process';
import fs from 'fs';
try {
  const out = execSync('bun run tsc --noEmit');
  fs.writeFileSync('tsc_out.txt', out.toString());
} catch(e) {
  fs.writeFileSync('tsc_out.txt', e.stdout.toString() + '\n' + e.stderr.toString());
}
