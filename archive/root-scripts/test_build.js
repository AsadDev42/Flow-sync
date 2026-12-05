const { execSync } = require('child_process');
try {
  console.log('Running vite build...');
  execSync('npx vite build', { stdio: 'inherit' });
  console.log('build passed successfully!');
} catch (error) {
  console.error('build failed.');
  process.exit(1);
}