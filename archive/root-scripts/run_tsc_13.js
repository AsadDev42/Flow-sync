const { execSync } = require('child_process');
const fs = require('fs');
try {
  const stdout = execSync('npx tsc --noEmit', { encoding: 'utf-8' });
  fs.writeFileSync('tsc_out_13.txt', 'SUCCESS\n' + stdout);
} catch (e) {
  fs.writeFileSync('tsc_out_13.txt', 'ERROR\n' + e.stdout);
}