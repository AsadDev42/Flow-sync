import fs from 'fs';
try {
  const reports = fs.readFileSync('src/pages/Reports.tsx', 'utf8');
  fs.writeFileSync('public/reports.txt', reports);
} catch (e) {
  fs.writeFileSync('public/reports.txt', e.toString());
}
try {
  const time = fs.readFileSync('src/pages/TimeTracker.tsx', 'utf8');
  fs.writeFileSync('public/time.txt', time);
} catch (e) {
  fs.writeFileSync('public/time.txt', e.toString());
}
