# 桃木剑下（备案名）· 太乙伏魔录 · 青岚守夜

竖屏国风道士割草小游戏，已按 Web / 微信小游戏结构规范化，可直接导入 **OhMyGame** 继续用画布生成美术与音频素材，或直接本地运行试玩。

> ⚠️ **微信开发者工具请勿导入仓库根目录！**
> 根目录是**网页版**入口（依赖 DOM）。小程序源码在 `wx-minigame/`，构建产物在 `dist-wx/`。
> 正确流程：`npm run build:wx` → 微信开发者工具【导入项目】选 **`dist-wx/`** 目录。
> 导错目录会报 `document.querySelector is not a function`。

## 目录结构

```text
gecao1/
├── index.html          # Web 入口页面
├── styles.css          # 国风玄门暗夜 · 宣纸朱砂 UI 样式
├── game.js             # Web 版核心逻辑（依赖 DOM，不能当小游戏入口）
├── platform.js         # Web 平台适配
├── wx-minigame/        # 微信小游戏源码（纯 Canvas，无 DOM）
│   ├── game.js         # 小游戏主入口（WX-V15）
│   ├── wx-adapter.js   # 视口/触摸/存储/音频/广告适配层
│   ├── game.json       # 小游戏竖屏配置
│   ├── project.config.json
│   └── smoke-test.js   # 离线冒烟测试（48 项）
├── dist-wx/            # 构建产物：微信开发者工具导入这个目录
├── DESIGN.md           # 游戏设计文档（供 OhMyGame Agent 与画布协作）
├── package.json        # 项目元数据与本地启动脚本
└── assets/             # 原创国风精灵素材
```

## 构建与导入微信小游戏

```bash
npm run build:wx     # 生成 dist-wx/（含 game.js、game.json、project.config.json、assets/）
```

然后在微信开发者工具中【导入项目】，**项目目录选择 `dist-wx/`**，AppID 使用 `wx92c6b42e25b2340a`。

## 在 OhMyGame 中打开

1. 打开 [OhMyGame](https://github.com/whitetowerai/ohmygame) 桌面客户端，选择打开本地文件夹：`E:\myworkspace\gecao1`
2. 侧边栏插件中可按需开启 **Web Game Studio** 与 **WeChat Mini Games** 插件
3. 让 Agent 阅读 `DESIGN.md`，即可在画布中继续生成高精国风角色 PNG、序列帧与古风 BGM/音效，并直接替换 `assets/` 中的资源

## 本地运行预览

```bash
python -m http.server 8080
```

浏览器访问 `http://127.0.0.1:8080/` 即可游玩。
