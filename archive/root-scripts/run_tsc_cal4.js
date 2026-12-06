import { execSync } from 'child_process';
import fs from 'fs';
try {
  const out = execSync('npx tsc --noEmit');
  console.log("Success");
} catch(e) {
  console.log(e.stdout.toString());
}