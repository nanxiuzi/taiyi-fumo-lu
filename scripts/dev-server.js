const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  // 站点图标：内联 SVG（朱砂印·鎏金太），消除 /favicon.ico 404 噪音
  if (urlPath === '/favicon.ico') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-cache' });
    res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#c94a34"/><text x="32" y="47" font-size="42" text-anchor="middle" fill="#ebc878" font-family="serif" font-weight="bold">太</text></svg>');
    return;
  }
  // 主页统一返回单文件内联版：一个请求即完整游戏，规避 game.js/贴图被缓存或拦截
  if (urlPath === '/' || urlPath === '/index.html') {
    const singlePath = path.join(ROOT, 'single.html');
    if (fs.existsSync(singlePath)) {
      res.writeHead(200, {
        'Content-Type': MIME['.html'],
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      });
      fs.createReadStream(singlePath).pipe(res);
      return;
    }
  }
  let relPath = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
  let filePath = path.resolve(ROOT, '.' + relPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  const sendFile = (target) => {
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(target).pipe(res);
  };

  fs.stat(filePath, (err, stats) => {
    if (!err && stats.isFile()) {
      sendFile(filePath);
      return;
    }
    const publicPath = path.resolve(ROOT, 'public', '.' + relPath);
    if (publicPath.startsWith(path.join(ROOT, 'public'))) {
      fs.stat(publicPath, (pubErr, pubStats) => {
        if (!pubErr && pubStats.isFile()) {
          sendFile(publicPath);
          return;
        }
        res.writeHead(404);
        res.end('Not Found');
      });
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Taiyi Fumo Lu dev server running at http://${HOST}:${PORT}`);
});
