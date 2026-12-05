import { exec } from 'child_process';
exec('node run.js', (err, stdout, stderr) => {
  console.log('stdout:', stdout);
  console.log('stderr:', stderr);
});
