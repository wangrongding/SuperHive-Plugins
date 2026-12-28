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
6. 在 Server 本机打开「设置 → 插件 → 已安装 → 导入插件 → 从本地导入」，从文件夹导入 `plugins/my-plugin`。核对权限，选测试房间，点「批准并启用 → 去房间打开」，验证亮暗主题、权限边界与多端同步。旧版客户端可从「插件市场 → 导入自定义插件」进入，批准后在房间右侧栏打开。
7. 提交 PR，GitHub Actions 会自动运行 `npm test` 检查清单合法性、安全规则和 `registry.json` 同步状态。

## 发布前检查

- 每个插件含 `superhive-plugin.json` 在内最多 **64 个文件**。每个文件最多 **1 MiB**（1,048,576 字节），合计最多 **5 MiB**（5,242,880 字节）。通过 ZIP 分享时，压缩包本身也有 5 MiB 上限，清单放在包根目录或唯一的顶层文件夹中。
- 使用相对路径，含目录名最长 240 个字符。禁止隐藏路径、符号链接、反斜杠和仅大小写不同的重名路径。面板入口和插件内 MCP 文件必须在包内，面板入口与包内路径逐字匹配。文件后缀限 `.html`、`.js`、`.mjs`、`.css`、`.json`、`.svg`、`.png`、`.jpg`、`.jpeg`、`.webp`、`.woff2`、`.md` 和 `.txt`。
- `testing` 是内置插件保留 ID。每个插件最多 16 个标签，每个标签长 1–32 个字符。`engines.superhive` 最多 64 个字符。整个市场索引最多 32 个分类、200 个插件，生成的 `registry.json` 最多 2 MiB。
- `catalog.meta.json` 中的 `featured`（精选）和 `official`（官方）只接受布尔值 `true` 或 `false`，省略时默认为 `false`。请勿用带引号的字符串。
- 客户端会整体解析索引。生成器按[客户端协议](https://github.com/wangrongding/SuperHive/blob/main/packages/protocol/src/plugin-market.ts)检查插件和分类数据。发现超限时请先修正源文件或 `catalog.meta.json`，再重新生成索引。

## 审核与安全要求

- **自包含无外链**：面板运行在无同源、禁止联网的沙箱 iframe 中，请勿在 HTML/JS/CSS 中引用任何外部 CDN 或发 `fetch` 请求。
- **最小权限原则**：只申请插件实际用到的权限，说明清楚用途；`apiVersion: 2` 优先。
- **MCP 工具透明可读**：如声明 `mcpServers`，必须使用清晰可读的源码脚本（例如 `./mcp.mjs`），不得混淆加密或执行危险 shell 拼接。
- **仅做向后兼容的资源变更**：已发布插件更新时，对已有 `resources` 只允许新增选填字段。

## 不想提 PR、只想自己用？

在个人仓库分享公开 GitHub 链接，或直接发送单个插件的 ZIP。接收方可在「设置 → 插件 → 已安装 → 导入插件」安装，由房主核对权限并启用。重新导入相同 ID 会替换已安装的文件并撤销旧授权。
