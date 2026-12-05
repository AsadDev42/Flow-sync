import { execSync } from 'child_process';
try {
  console.log(execSync('node test_rpc_exec.js').toString());
} catch (e) {
  console.log(e.stdout.toString());
}
