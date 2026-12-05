const { execSync } = require('child_process');
try {
  const output = execSync('npx tsc --noEmit', { stdio: 'pipe' });
  console.log(output.toString());
} catch (e) {
  console.log(e.stdout.toString());
  console.log(e.stderr.toString());
}