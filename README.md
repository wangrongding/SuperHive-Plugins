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

在主仓插件市场一键安装落地前，复制任意插件文件夹即可在 SuperHive 中使用（无需重启）：

```bash
# 将 <plugin-id> 替换为 kanban / decisions / bookmarks / dice
cp -r plugins/<plugin-id> ~/.superhive/plugins/<plugin-id>
```

随后在 SuperHive 界面打开 **「设置 → 插件 → 刷新」**，勾选要启用的房间与权限并点击 **「批准并启用」** 即可。

## 自己随便自定义插件 / Build Your Own Plugin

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
