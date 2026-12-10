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

// 清空旧内容：目录被微信开发者工具占用时 rmSync 会 EBUSY，改为逐项删除、跳过被锁定项
fs.mkdirSync(DIST_WX, { recursive: true });
for (const entry of fs.readdirSync(DIST_WX)) {
  try {
    fs.rmSync(path.join(DIST_WX, entry), { recursive: true, force: true });
  } catch (err) {
    console.warn(`跳过被占用的旧文件 ${entry}：${err.code || err.message}`);
  }
}
// 排除项：smoke-test.js（测试脚本）、preview.html（浏览器预览壳，含 DOM 代码，不入小程序包）
const EXCLUDE = (p) => !p.endsWith('smoke-test.js') && !p.endsWith('preview.html');
copyRecursive(WX_SRC, DIST_WX, EXCLUDE);
copyRecursive(path.join(ROOT, 'assets'), path.join(DIST_WX, 'assets'), (p) => {
  // 微信主包限 4MB：web 字体（约 9.8MB）不进小游戏包，wx 入口为 canvas 自绘不依赖它们
  return !p.includes('assets' + path.sep + 'fonts');
});

// 包体统计（微信主包限 4MB）
function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(p);
    else total += fs.statSync(p).size;
  }
  return total;
}
const kb = (dirSize(DIST_WX) / 1024).toFixed(1);

// 清理因过滤产生的空目录（如 assets/fonts）
function removeEmptyDirs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const p = path.join(dir, entry.name);
    removeEmptyDirs(p);
    if (fs.readdirSync(p).length === 0) fs.rmdirSync(p);
  }
}
removeEmptyDirs(DIST_WX);

console.log(`Built WeChat Mini Game bundle into dist-wx/  (${kb} KB, 限 4096 KB)`);
if (Number(kb) > 3800) {
  console.warn('警告：包体接近/超过微信主包 4MB 限制！');
}
