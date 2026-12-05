const { execSync } = require('child_process');
const fs = require('fs');
try {
  const stdout = execSync('node run_build_test.js', { encoding: 'utf-8' });
  fs.writeFileSync('build_out.txt', stdout);
} catch (e) {
  fs.writeFileSync('build_out.txt', String(e));
}