const { execSync } = require('child_process');
const fs = require('fs');
try {
  const stdout = execSync('node check_tsc.js', { encoding: 'utf-8' });
  fs.writeFileSync('tsc_out.txt', stdout);
} catch (e) {
  fs.writeFileSync('tsc_out.txt', String(e));
}