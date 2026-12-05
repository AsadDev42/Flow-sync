import { execSync } from 'child_process';

try {
  console.log('Running tsc...');
  const output = execSync('npx tsc --noEmit', { encoding: 'utf-8' });
  console.log('TSC Output:\n', output);
} catch (error) {
  console.error('TSC Error:\n', error.stdout);
}
