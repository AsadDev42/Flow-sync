const fs = require('fs');
try {
  console.log(fs.readFileSync('tsc_out_11.txt', 'utf-8'));
} catch (e) {}