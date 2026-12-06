const fs = require('fs');
const path = require('path');

function walkDir(dir, callback) {
  fs.readdirSync(dir).forEach(f => {
    let dirPath = path.join(dir, f);
    let isDirectory = fs.statSync(dirPath).isDirectory();
    if (isDirectory) {
      walkDir(dirPath, callback);
    } else {
      callback(path.join(dir, f));
    }
  });
}

const filesToProcess = ['index.html', 'README.md', 'supabase_schema.sql'];
walkDir('src', (filePath) => {
  if (filePath.endsWith('.tsx') || filePath.endsWith('.ts') || filePath.endsWith('.css') || filePath.endsWith('.html')) {
    filesToProcess.push(filePath);
  }
});

filesToProcess.forEach(file => {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    let newContent = content
      .replace(/OneFlow/g, 'OneHive')
      .replace(/oneflow\.ai/g, 'OneHivePro.com')
      .replace(/oneflow\.com/g, 'OneHivePro.com')
      .replace(/oneflow/g, 'onehive')
      .replace(/FlowSync/g, 'OneHive')
      .replace(/flowsync/g, 'onehive');
    
    if (content !== newContent) {
      fs.writeFileSync(file, newContent);
      console.log('Updated ' + file);
    }
  }
});
