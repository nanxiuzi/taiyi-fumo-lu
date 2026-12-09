// 生成单文件内联版 index.html：全部游戏 JS 与精灵贴图 data URI 内嵌。
// 页面只依赖一个 HTML 请求即可运行，彻底规避缓存陈旧、路径前缀、代理拦截
// 导致的 game.js / assets/*.png 加载失败（真机、受限 webview 排查利器）。
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'single.html');

const SPRITES = [
  'taoist',
  'zombie',
  'ghost',
  'guard',
  'boss',
  'boss_corpse',
  'boss_tree',
  'talisman',
  'sword',
];

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const gameJs = fs.readFileSync(path.join(ROOT, 'game.js'), 'utf8');
if (gameJs.includes('</script')) {
  throw new Error('game.js 包含 </script，无法安全内联');
}

// 1. 精灵贴图 → base64 data URI，注入全局 __TAIYI_SPRITE_DATA__
const spriteData = {};
for (const name of SPRITES) {
  spriteData[name] = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', name + '.png')).toString('base64');
}
const inject =
  '\n<script>;(function(){window.__TAIYI_SPRITE_DATA__=' +
  JSON.stringify(spriteData) +
  ';})();</script>\n';
if (!html.includes('</head>')) {
  throw new Error('index.html 缺少 </head>');
}
html = html.replace('</head>', inject + '</head>');

// 2. game.js 内联，替换外链 script 标签（允许带 ?v= 版本号参数以对抗陈旧缓存）
const tagRe = /<script src="game\.js(\?[^"]*)?"><\/script>/;
if (!tagRe.test(html)) {
  throw new Error('index.html 缺少 game.js 外链 script 标签');
}
html = html.replace(tagRe, () => '<script>\n' + gameJs + '\n</script>');

fs.writeFileSync(OUT, html);
const kb = Math.round(fs.statSync(OUT).size / 1024);
console.log(`Built single-file bundle: single.html (${kb} KB, 内嵌贴图 ${SPRITES.length} 张)`);
