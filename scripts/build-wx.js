const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WX_SRC = path.join(ROOT, 'wx-minigame');
const DIST_WX = path.join(ROOT, 'dist-wx');

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(DIST_WX, { recursive: true, force: true });
fs.mkdirSync(DIST_WX, { recursive: true });

copyRecursive(WX_SRC, DIST_WX);
copyRecursive(path.join(ROOT, 'assets'), path.join(DIST_WX, 'assets'));

console.log('Built WeChat Mini Game bundle into dist-wx/');
