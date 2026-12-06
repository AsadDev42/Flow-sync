const { exec } = require('child_process');
exec('node test_build.js', (error, stdout, stderr) => {
  const fs = require('fs');
  fs.writeFileSync('run_build_out.js', stdout + '\n' + stderr);
});