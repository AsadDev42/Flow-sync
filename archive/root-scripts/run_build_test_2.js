const { execSync } = require('child_process');
try {
  const stdout = execSync('npm run build', { encoding: 'utf-8' });
  console.log('SUCCESS');
} catch (e) {
  console.log('ERROR:', e.stdout ? e.stdout.toString() : e);
}