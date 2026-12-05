import { exec } from 'child_process';
exec('npm run build', (err, stdout, stderr) => {
  if (err) {
    console.error('Error:', err);
    console.error('Stderr:', stderr);
    return;
  }
  console.log('Build successful!');
});