const { execSync } = require('child_process');
try {
  const stdout = execSync('cat build_out_2.txt', { encoding: 'utf-8' });
  console.log(stdout);
} catch (e) {}