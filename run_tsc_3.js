const { execSync } = require('child_process');
try {
  execSync('npx tsc --noEmit', { stdio: 'inherit' });
  console.log('TSC passed');
} catch (e) {
  console.error('TSC failed');
}