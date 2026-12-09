const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WX_SRC = path.join(ROOT, 'wx-minigame');
const DIST_WX = path.join(ROOT, 'dist-wx');

function copyRecursive(src, dest, filter) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry), filter);
    }
  } else {
    if (filter && !filter(src)) return;
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(DIST_WX, { recursive: true, force: true });
fs.mkdirSync(DIST_WX, { recursive: true });

copyRecursive(WX_SRC, DIST_WX);
copyRecursive(path.join(ROOT, 'assets'), path.join(DIST_WX, 'assets'), (p) => {
  // 微信主包限 4MB：web 字体（约 9.8MB）不进小游戏包，wx 入口为 canvas 自绘不依赖它们
  return !p.includes('assets' + path.sep + 'fonts');
});

console.log('Built WeChat Mini Game bundle into dist-wx/');
