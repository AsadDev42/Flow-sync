import { execSync } from 'child_process';
try {
  console.log(execSync('node test_fk.js').toString());
} catch (e) {
  console.log(e.stdout.toString());
  console.log(e.stderr.toString());
}
