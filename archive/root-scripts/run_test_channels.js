import { execSync } from 'child_process';

try {
  const output = execSync('node test_channels_query.js', { encoding: 'utf-8' });
  console.log(output);
} catch (error) {
  console.error(error.stdout);
  console.error(error.stderr);
}
