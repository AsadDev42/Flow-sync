import { execSync } from 'child_process';
import { readFileSync } from 'fs';

try {
  const output = execSync('node test_channels_query.js', { encoding: 'utf-8' });
  console.log("OUTPUT:\n", output);
} catch (e) {
  console.log("ERROR:\n", e.stdout);
}
