const { execSync } = require('child_process');
try {
  const stdout = execSync('node check_tsc_11.js', { encoding: 'utf-8' });
  console.log(stdout);
} catch (e) {}