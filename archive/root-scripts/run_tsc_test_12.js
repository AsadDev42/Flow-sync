const { execSync } = require('child_process');
const fs = require('fs');
try {
  const stdout = execSync('node run_tsc_test_11.js', { encoding: 'utf-8' });
  fs.writeFileSync('tsc_out_11.txt', stdout);
} catch (e) {
  fs.writeFileSync('tsc_out_11.txt', String(e));
}