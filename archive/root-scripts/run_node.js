import { execSync } from 'child_process';
import { readFileSync } from 'fs';

try {
  // Use node instead of bun
  const output = execSync('node test_channels_query.js', { encoding: 'utf-8' });
  console.log("OUTPUT:\n", output);
} catch (e) {
  console.log("ERROR:\n", e.stdout, e.stderr);
}
