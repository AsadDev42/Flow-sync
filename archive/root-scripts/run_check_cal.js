import { execSync } from 'child_process';
try {
  const out = execSync('node check_cal_cols.js');
  console.log(out.toString());
} catch(e) {
  console.error(e.toString());
}
