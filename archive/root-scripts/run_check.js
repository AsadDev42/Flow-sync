const { exec } = require('child_process');
exec('node run_tsc.js', (error, stdout, stderr) => {
  console.log(stdout);
  console.error(stderr);
});