# Contributing to SuperHive Plugins

欢迎向 `SuperHive-Plugins` 提交你的自定义插件！本仓库同时服务于官方示例与社区插件索引。

## 快速开始

1. Fork 并克隆本仓库，确保本地已安装 Node.js >= 20（零外部依赖，无需 `npm install`）。
2. 使用脚手架生成新的 v2 插件目录：
   ```bash
   npm run create -- my-plugin --name "我的插件"
   ```
3. 编辑 `plugins/my-plugin/superhive-plugin.json` 以及 `panel.html` / `panel.css` / `panel.js`。
4. 在 `catalog.meta.json` 的 `plugins` 字段中补充你的插件分类和标签：
   ```json
   "my-plugin": {
     "category": "utility",
     "tags": ["notes", "team"],
     "featured": false,
     "official": false
   }
   ```
5. 重新生成索引并运行全量校验测试：
   ```bash
   npm run build:registry
   npm test
   ```
6. 在本地 SuperHive 测试：将 `plugins/my-plugin` 复制到你的 SuperHive 数据目录下的 `plugins/`，在界面打开「设置 → 插件 → 刷新 → 批准并启用」验证亮/暗主题、权限边界与多端同步。
7. 提交 PR，GitHub Actions 会自动运行 `npm test` 检查清单合法性、安全规则和 `registry.json` 同步状态。

## 审核与安全要求

- **自包含无外链**：面板运行在无同源、禁止联网的沙箱 iframe 中，请勿在 HTML/JS/CSS 中引用任何外部 CDN 或发 `fetch` 请求。
- **最小权限原则**：只申请插件实际用到的权限，说明清楚用途；`apiVersion: 2` 优先。
- **不夹带无关大文件或软链接**：单文件不超过 2 MiB，插件总大小不超过 8 MiB，禁止符号链接和未知二进制文件。
- **MCP 工具透明可读**：如声明 `mcpServers`，必须使用清晰可读的源码脚本（例如 `./mcp.mjs`），不得混淆加密或执行危险 shell 拼接。
- **仅做向后兼容的资源变更**：已发布插件更新时，对已有 `resources` 只允许新增选填字段。

## 不想提 PR、只想自己用？

完全可以！你不需要把插件提交到本仓库：
- 直接把插件目录放进自己电脑的 SuperHive `plugins/` 目录即可在「设置 → 插件」启用；
- 也可以放在你自己的 GitHub 仓库里分享给朋友或团队。
