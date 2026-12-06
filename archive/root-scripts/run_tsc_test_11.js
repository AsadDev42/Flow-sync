const { execSync } = require('child_process');
try {
  const stdout = execSync('npx tsc --noEmit', { encoding: 'utf-8' });
  console.log('SUCCESS:\n' + stdout);
} catch (e) {
  console.log('ERROR:\n' + e.stdout);
}