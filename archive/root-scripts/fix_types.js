const fs = require('fs');
let content = fs.readFileSync('src/lib/database.types.ts', 'utf8');

content = content.replace(/Update:\s*\{[\s\S]*?\n\s*\}/g, match => {
  return match + '\n          Relationships: any[]';
});

content = content.replace(/Update:\s*any\s*\}/g, match => {
  return 'Update: any; Relationships: any[] }';
});

fs.writeFileSync('src/lib/database.types.ts', content);
console.log('Done');