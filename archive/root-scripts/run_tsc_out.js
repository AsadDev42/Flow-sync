const { execSync } = require('child_process');
const fs = require('fs');
try {
  const out = execSync('npx tsc --noEmit', { encoding: 'utf8' });
  fs.writeFileSync('tsc_out.txt', out);
} catch (e) {
  fs.writeFileSync('tsc_out.txt', e.stdout || e.message);
}