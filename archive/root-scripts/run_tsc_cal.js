const { execSync } = require('child_process');
const fs = require('fs');

try {
  const out = execSync('npx tsc --noEmit');
  fs.writeFileSync('tsc_out.txt', out.toString());
} catch(e) {
  fs.writeFileSync('tsc_out.txt', e.stdout.toString() + '\n' + e.stderr.toString());
}
