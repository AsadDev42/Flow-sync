const { execSync } = require('child_process');
const fs = require('fs');
try {
  const out = execSync('npm run build', { encoding: 'utf8' });
  fs.writeFileSync('build_out.txt', out);
} catch (e) {
  fs.writeFileSync('build_out.txt', e.stdout || e.message);
}