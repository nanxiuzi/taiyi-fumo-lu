# 太乙伏魔录 · 青岚守夜

竖屏国风道士割草小游戏，已按 Web / 微信小游戏结构规范化，可直接导入 **OhMyGame** 继续用画布生成美术与音频素材，或直接本地运行试玩。

## 目录结构

```text
gecao1/
├── index.html          # Web 入口页面
├── styles.css          # 国风玄门暗夜 · 宣纸朱砂 UI 样式
├── game.js             # 核心战斗循环、10 种法门、Boss 战与渲染逻辑
├── DESIGN.md           # 游戏设计文档（供 OhMyGame Agent 与画布协作）
├── package.json        # 项目元数据与本地启动脚本
├── game.json           # 微信小游戏竖屏配置
├── project.config.json # 微信开发者工具配置
└── assets/             # 原创国风 SVG 精灵素材（可随时替换为高精 PNG）
    ├── taoist.svg
    ├── zombie.svg
    ├── ghost.svg
    ├── guard.svg
    ├── boss.svg
    ├── talisman.svg
    └── sword.svg
```

## 在 OhMyGame 中打开

1. 打开 [OhMyGame](https://github.com/whitetowerai/ohmygame) 桌面客户端，选择打开本地文件夹：`E:\myworkspace\gecao1`
2. 侧边栏插件中可按需开启 **Web Game Studio** 与 **WeChat Mini Games** 插件
3. 让 Agent 阅读 `DESIGN.md`，即可在画布中继续生成高精国风角色 PNG、序列帧与古风 BGM/音效，并直接替换 `assets/` 中的资源

## 本地运行预览

```bash
python -m http.server 8080
```

浏览器访问 `http://127.0.0.1:8080/` 即可游玩。
