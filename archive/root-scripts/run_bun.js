import { execSync } from 'child_process';

try {
  const output = execSync('bun test_channels_query.js', { encoding: 'utf-8' });
  console.log("OUTPUT:\n", output);
} catch (e) {
  console.log("ERROR:\n", e.stdout, e.stderr);
}
