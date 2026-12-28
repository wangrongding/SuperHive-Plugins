# SuperHive Plugins

[SuperHive](https://github.com/wangrongding/SuperHive) 官方与社区插件仓库：提供精选即用插件、插件市场索引（`registry.json`）、v2 开发模板、自动化校验工具，以及让 AI Agent 帮你现场写自定义插件的 Skill。

> Official & community plugin repository, registry index, starter template, validator, and AI authoring skill for [SuperHive](https://github.com/wangrongding/SuperHive).

## 已收录插件 / Available Plugins

| 插件 / Plugin | ID | API | 分类 | 能力简介 |
| --- | --- | --- | --- | --- |
| **任务看板** / Task Board | `kanban` | v2 | 协作流程 | 房间共享看板（待办 / 进行中 / 待复核 / 已完成）、优先级与负责人、`/task` 命令、支持 Agent 通过 `hive_plugin_*` 协同更新 |
| **决策记录** / Decision Log | `decisions` | v2 | 协作流程 | 团队方案与 ADR 拍板流转（待拍板 / 已采纳 / 已驳回 / 已替代）、完整变更历史、一键引用到输入框、`/decide` 命令 |
| **房间书签** / Room Bookmarks | `bookmarks` | v2 | 知识与资料 | 收藏房间链接/文档/常用片段、置顶与搜索筛选、一键插入输入框、`/save` 命令 |
| **骰子** / Dice | `dice` | v1 | 趣味与示例 | 经典入门示例：侧栏面板 + `/roll 2d6` 斜杠命令 + `roll_dice` stdio MCP 工具 + 沙箱隔离自检 |

## 立即试用 / Quick Install

在 Server 所在电脑或已配对的房主设备上打开 **设置 → 插件**。安装和更新后需要房主审批。

1. 在 **插件市场** 找到「任务看板」，检查来源和权限，点 **安装**。如果收到了别人分享的插件，可在 **已安装 → 导入插件** 粘贴公开 GitHub 仓库或子目录（如 `wangrongding/SuperHive-Plugins/plugins/kanban`），也可点 **从本地导入 → 上传 .zip 插件包**。Server 本机还支持 **从文件夹导入**。
2. 在 **已安装** 核对权限。v2 选择房间，按需给访客和 Agent 授权，再点 **批准并启用**。v1 点 **批准** 后在所有房间生效。MCP 工具需要单独确认。
3. 有面板的插件可点 **去房间打开**。如果当前版本没有这个按钮，到目标房间右侧栏选择固定的页签（如「看板」）或「插件」。也可以发送 `/task 补齐登录单测` 打开任务看板。

只导入可信来源。重新导入或更新同 ID 的插件会替换文件，撤销旧授权，并移除该插件写入的 MCP 配置。每个插件含清单最多 **64 个文件**，单个文件最多 **1 MiB**，合计最多 **5 MiB**。ZIP 包本身也不能超过 **5 MiB**。完整规则见[贡献指南](./CONTRIBUTING.md)。

In **Settings → Plugins**, install from **Plugin Market** or select **Installed → Import plugin** to use GitHub, a ZIP archive or a folder on the Server computer. Review permissions, choose the room for a v2 plugin and click **Approve and enable**. Use **Open in room** for a plugin with a panel, or find its tab in the room sidebar. A v1 approval applies to all rooms.

## 制作自己的插件 / Build Your Own Plugin

### 方式 A：直接让房间里的 Agent 帮你写（零门槛）
本仓库内置了 [`skills/superhive-plugin-author/SKILL.md`](./skills/superhive-plugin-author/SKILL.md)。装上这个 Skill 后，你可以直接在 SuperHive 房间里告诉 Agent：

> “帮我做一个「每日站会 / 需求排期 / 费用报销」插件，放进我的 SuperHive 插件目录并校验通过。”

因为 SuperHive v2 插件只需声明 `superhive-plugin.json` 数据模型 + 静态面板，无需编译后端，Agent 生成完后在「设置 → 插件」点一下「刷新 → 批准并启用」就能立刻用。

### 方式 B：用脚手架手写
无需安装任何 npm 依赖（Node.js >= 20 即可）：

```bash
# 1. 创建插件脚手架
npm run create -- my-plugin --name "我的插件"

# 2. 校验单个插件目录
node scripts/validate.mjs plugins/my-plugin

# 3. 更新索引并运行全量校验
npm run build:registry
npm test
```

## 目录结构 / Repository Layout

```text
├── plugins/                        # 可直接复制到 SuperHive plugins/ 的纯净插件目录
│   ├── kanban/                     # v2 轻量任务看板
│   ├── decisions/                  # v2 决策记录 (ADR)
│   ├── bookmarks/                  # v2 房间书签与片段
│   └── dice/                       # v1 示例插件（含 stdio MCP）
├── templates/v2-starter/           # 最小 v2 共享记录插件模板
├── skills/superhive-plugin-author/ # 让 Agent 编写自定义插件的 Skill
├── scripts/                        # 零依赖校验器、脚手架、registry 生成器与单测
├── docs/market-integration-plan.md # SuperHive 主仓插件市场接入方案
├── catalog.meta.json               # 市场分类与精选配置
└── registry.json                   # 自动生成的插件市场索引（含每文件 SHA-256）
```

## 参与贡献 / Contributing

欢迎提 PR 分享你的插件，详见 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## License

[MIT](./LICENSE)
