const { execSync } = require('child_process');
try {
  const output = execSync('npx tsc --noEmit', { encoding: 'utf8' });
  console.log('SUCCESS');
} catch (e) {
  console.log('ERROR:', e.stdout);
}