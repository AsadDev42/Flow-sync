import { execSync } from 'child_process';
try {
  execSync('bun run test_tsc_4.js', { stdio: 'inherit' });
} catch (e) {}