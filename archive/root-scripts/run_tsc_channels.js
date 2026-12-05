const { execSync } = require('child_process');
try {
  const stdout = execSync('npx tsc --noEmit', { encoding: 'utf-8' });
  console.log('SUCCESS:', stdout);
} catch (e) {
  console.log('ERROR:', e.stdout);
}