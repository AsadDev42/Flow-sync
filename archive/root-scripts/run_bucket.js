const { execSync } = require('child_process');
try {
  const output = execSync('node create_bucket.js', { encoding: 'utf-8' });
  console.log(output);
} catch (e) {
  console.error(e.stdout || e.message);
}