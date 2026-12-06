import { execSync } from 'child_process';
try {
  execSync('bun run tsc --noEmit', { stdio: 'inherit' });
  console.log('TypeScript check passed');
} catch (error) {
  console.error('TypeScript check failed', error);
  process.exit(1);
}