import fs from 'fs';
const files = fs.readdirSync('src/pages');
fs.writeFileSync('pages.txt', files.join('\n'));