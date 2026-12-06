const { execSync } = require('child_process');
const fs = require('fs');
try {
  const stdout = execSync('node test_channels_query.js', { encoding: 'utf-8' });
  fs.writeFileSync('channels_out.txt', 'SUCCESS:\n' + stdout);
} catch (e) {
  fs.writeFileSync('channels_out.txt', 'ERROR:\n' + e.stdout + '\n' + e.stderr);
}