# SuperHive 插件市场与自定义插件接入方案

> 面向 `wangrongding/SuperHive` 主仓的实施设计方案，与独立插件仓库 `wangrongding/SuperHive-Plugins` 配套。

本文记录早期设计。安装和审批步骤见 [README](../README.md)，发布限制见 [贡献指南](../CONTRIBUTING.md)。当前插件包最多包含 64 个文件，单文件上限 1 MiB，合计上限 5 MiB。

## 一、目标与原则

让用户在「设置 → 插件」里拥有 **3 层渐进式能力**，同时**100% 保留现有沙箱隔离与房主审批安全模型**：

1. **零门槛逛市场一键装**：直接浏览 `SuperHive-Plugins` 官方与社区精选插件，看清楚权限和提供的能力，一键下载到本机 `plugins/` 目录。
2. **任意来源随便装（开放自定义）**：不强制经过官方审核——用户可贴任意 GitHub 仓库（`owner/repo` 或 `owner/repo/path@ref`）或选本地文件夹导入，装给自己和房间使用。
3. **自然语言让 Agent 现写插件**：结合 `superhive-plugin-author` Skill，用户在房间里直接让 Agent 按需生成自定义 v2 插件到本机 `plugins/` 目录，刷新批准即刻可用。

### 安全红线（不变）
- **下载 ≠ 启用**：市场/GitHub 安装只负责安全落盘到 `plugins/<id>/`，不自动写 `.grants.json`，也不自动写 MCP 配置；安装后必须由本机房主在界面逐项审批权限并启用。
- **不执行安装物代码**：下载与校验阶段完全静态解析 `superhive-plugin.json`、检查文件白名单与路径逃逸，不运行 `npm install` 或任何钩子脚本。
- **权限升级重审**：更新插件后若新增权限、改了资源结构或改了 MCP 命令，沿用现有 `PluginRegistry` 机制自动标「需重新批准 / 重新确认」。

---

## 二、仓库与索引契约（已落地于 `SuperHive-Plugins`）

`SuperHive-Plugins` 根目录提供由 CI 自动校验的 `registry.json`：

- 拉取地址（默认）：
  `https://raw.githubusercontent.com/wangrongding/SuperHive-Plugins/main/registry.json`
- 允许房主在设置或环境变量（如 `HIVE_PLUGIN_REGISTRY_URL`）配置自定义索引源 / 企业内网源。
- 每条插件元数据包含：
  - 基本信息：`id`、`apiVersion`、`name` / `nameEn`、`version`、`description` / `descriptionEn`、`author`、`homepage`、`engines`
  - 分类与标记：`category`、`tags`、`featured`、`official`
  - 权限与能力预览：`permissions`、`guests`、`contributes`（panels/commands/resources/mcpServers）
  - 完整性校验：`path`、`totalBytes`、`files: [{ path, bytes, sha256 }]`

---

## 三、主仓分阶段实施规划

### Phase 1：轻量插件市场（精选浏览 + 一键安装 / 更新 / 卸载）

#### 1. Protocol (`packages/protocol`)
新增插件市场相关 schema：
- `pluginRegistrySchema`（解析 `registry.json`，兼容未知可选字段以便平滑演进）
- `pluginInstallRequestSchema`：
  - `{ source: "registry", pluginId: string }`
  - `{ source: "github", repo: string, subdir?: string, ref?: string }`
- `pluginInstallResultSchema`：`{ plugin: LocalPlugin, installedFrom: ... }`

#### 2. Server (`apps/server/src/plugin-market.ts` + `local-routes.ts`)
复用 `apps/server/src/skill-market.ts` 的安全下载模式（白名单域名、大小/文件数上限、超时、无重定向跳外站、拒绝软链与 `..` 路径）：
- `GET /api/local/plugins/market`（仅本机房主 `authorizeHere`）
  - 拉取并短时缓存（如 10 分钟，支持 `?refresh=1`）`registry.json`；
  - 对照本机 `PluginRegistry` 标注每条插件的状态：`not-installed` / `installed` / `update-available`。
- `POST /api/local/plugins/install`（仅本机房主，沙箱模式按配置受控）
  - 校验目标 `id` 合法且不覆盖内置 `testing`；
  - 下载全部文件到临时目录 → 逐文件校验 `sha256`、扩展名白名单（复用 `ASSET_TYPES` + `.md`）和 `pluginManifestSchema.parse` → 检查 `engines.superhive` 兼容 → 原子替换进入 `plugins/<id>/`；
  - 写入 `.source.json`（隐藏文件，`PluginRegistry.scan()` 已自动忽略 `.` 开头文件）记录安装来源与版本，便于后续检查更新；
  - 触发 `onChange()` 推送 `plugins.changed`。
- `DELETE /api/local/plugins/:id`（卸载，仅本机房主）
  - 先调用既有 `revoke(id)` 清理授权与本机 MCP 配置，再安全移除 `plugins/<id>/`（保留数据库历史记录或按二次确认提示说明）。

#### 3. Web (`apps/web/src/plugins.tsx`)
在「设置 → 插件」内将单一列表升级为清晰的双页签（风格对齐「Agent 运行时」的 Skill 市场 / MCP 商店）：
- **「已安装」页签**：保留现有批准、按房间授权、MCP 确认、撤销，新增「检查更新」「卸载」按钮。
- **「插件市场」页签**：
  - 顶部搜索框 + 分类筛选（全部 / 协作流程 / 知识与资料 / 效率工具 / 趣味与示例）；
  - 每张卡片展示名称、简介、申请权限标签、提供的能力（面板 / 命令 / 共享记录 / MCP）、官方/社区标记；
  - 点击「安装」→ 下载完成自动切回「已安装」并高亮展开该插件的权限审批面板，实现「一键安装 → 审批启用」顺滑闭环。

---

### Phase 2：开放任意来源安装（让用户随便自定义插件）

在「插件市场」顶部增加「**从 GitHub 或本地导入**」入口：
1. **从 GitHub 安装**：
   - 输入 `owner/repo`、`owner/repo/plugins/my-plugin` 或完整 GitHub URL；
   - 复用 `skill-market.ts` 的 GitHub Tree API + blob sha 核对逻辑，自动定位 `superhive-plugin.json`，静态校验通过后落盘到 `plugins/<id>/`。
   - 明确提示「来自第三方仓库，启用前请核对权限清单」。
2. **本地文件夹 / `.zip` 导入**：
   - 桌面端直接调系统目录选择器复制或软链校验导入，网页端支持上传 `.zip` 插件包并在服务端安全解压校验（防 Zip Slip、限大小与文件数）。
   - 提供「打开插件目录」快捷按钮，方便本地边改边点「刷新」实时调试。

---

### Phase 3：AI 对话式创建自定义插件（SuperHive 差异化体验）

1. **内置/推荐 `superhive-plugin-author` Skill**：
   - 将本仓库 `skills/superhive-plugin-author/SKILL.md` 纳入主仓或 Skill 推荐列表；
   - 在「设置 → 插件」增加「**让 Agent 帮我做一个插件**」引导卡片：一键把需求模板填入当前房间输入框（例如 `@Agent 请按 SuperHive v2 插件规范帮我创建一个「日报汇总」插件，保存到我的 plugins 目录并校验通过`）。
2. **一键自检与刷新**：
   - Agent 写完插件后，用户在界面点一下「刷新 → 批准并启用」，30 秒内拥有自己的房间专属面板与共享数据表，无需手写代码或配置数据库。

---

## 四、建议排期与验证标准

| 阶段 | 范围 | 预计工作量 | 核心验收标准 |
| --- | --- | --- | --- |
| **Phase 1** | 市场索引接口 + 校验安装/更新/卸载 + 设置页双页签 | 1–2 天 | 从 `SuperHive-Plugins` 一键装 `kanban`/`decisions`/`bookmarks` 并完成审批、使用、更新、卸载全链路单测 + 浏览器验收 |
| **Phase 2** | 任意 GitHub 仓库安装 + 本地导入/打开目录 | 1 天 | 任意独立 GitHub 插件仓可零审核安装；路径逃逸/坏清单/超限体积均被拦截 |
| **Phase 3** | 内置 `superhive-plugin-author` Skill + 界面快捷入口 | 0.5 天 | 真实房间内让 Agent 现写一个自定义插件，刷新后直接批准启用无报错 |
