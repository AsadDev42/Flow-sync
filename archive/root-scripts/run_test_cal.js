import { execSync } from 'child_process';
try {
  const out = execSync('bun run tsc --noEmit');
  console.log(out.toString());
} catch(e) {
  console.error(e.stdout.toString());
  console.error(e.stderr.toString());
}
