import { exec } from 'child_process';

exec('npx tsc --noEmit', (error, stdout, stderr) => {
  if (error) {
    console.error(`tsc error: ${error.message}`);
    console.error(`stdout: ${stdout}`);
    console.error(`stderr: ${stderr}`);
    return;
  }
  console.log('TypeScript check passed.');
});
