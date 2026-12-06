const { execSync } = require('child_process');
const fs = require('fs');
try {
  const stdout = execSync('node run_build_test_2.js', { encoding: 'utf-8' });
  fs.writeFileSync('build_out_2.txt', stdout);
} catch (e) {
  fs.writeFileSync('build_out_2.txt', String(e));
}