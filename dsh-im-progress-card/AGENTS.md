# dsh-im-progress-card 技术说明

**`2026-12-29` 插件页迭代（未发布）**：新增 `icon` 已存在不变，补 `meta.detail` + `docs/DETAIL.md`/`DETAIL.zh.md`；补 `Config` schema 与 `client.js`（插件页行配置表单、设置页、启用引导）；`dsh.client` 声明 `platform: web` 与 settings-general / settings / plugin-manager 注入依赖。随后按用户要求修复表单样式注入并改造成官方 `SettingsForm`，同时在设置菜单注册 `settings.section`（id `im-progress-card`、order 150）作为独立设置页。单测 19/19、`publish:check` 通过。

## 契约

- Host-only bundle，向 `ctx.im.outputs` 注册一个 `ImOutputRenderer`（默认 id `progress-card`）。分派会话只有在 `spec.output` 等于该 id 时才会被宿主驱动 `begin → update → end`；入口在 `lib/index.js`，`inject: ['im']`。
- 渲染器只使用 `ImActivity`（读取 `text` / `tool` 段，忽略 `reasoning`）、`ImOutputIO.stream` / `send` 与 `ctx.im.markdown.parse`，不 import DSH 内部包，卡片元素全部由 markdown 解析结果组成。
- 回合结束时若该轮没有成功的 `im_reply` / `im_send` / `im_send_file` 调用，卡片会把最后一段文本作为兜底回复；通过 `im_*` 发布过时不重复。
- 导出 `Config` schema（schemastery，四个字段 `rendererId` / `maxSteps` / `throttleMs` / `tickMs` 都声明 `.volatile()`，与 `normalizeRendererOptions` 的默认值一致）：schema 在模块作用域按 DSH 安装绝对路径动态加载 schemastery 构造；`Config` 同时挂在默认导出上（Loader 只从 default 对象读 schema）。改配置由 loader 就地更新，无需重启；`apply` 仍用 `normalizeRendererOptions` 防御性归一。
- 客户端半体 `client.js`（`exports.inject = ['slots', 'configForms']`）：
  - 用官方 primitives 的 `SettingsFormModel` 包装 `ctx.configForms.get('dsh-im-progress-card')`，字段规则用自定义 spec（rendererId 文本、maxSteps 整数 ≥1、throttleMs ≥300、tickMs ≥1000；空文本走 `unset` 回落 Host 默认值），界面用官方 `SettingsForm` + `SettingsValueField`（保存/放弃/只读/不可用状态交给官方组件）。
  - `settings.section`（id `im-progress-card`、order 150、label「IM 执行进度卡片」）与 `settings.section.icon`（同 id，图标 `IconPlayOutlineMedium` 候选链）——设置菜单里的独立设置页。
  - `plugins.row.config`（key `dsh-im-progress-card#dsh-im-progress-card`）复用同一个表单模型与组件（`view: 'page' | 'summary'`），与设置页读写同一份 Host 配置、实时同步。
  - `plugins.bundle.activation`（key `dsh-im-progress-card`）启用后引导，提示把机器人 `access.dispatch.output` 设为 `progress-card`。
  - 样式表注入时**新建元素必须写 `style.textContent = styleText`**（漏写会出现"类名都在、样式全无"的裸表单；2026-12-29 实测修复），并继续按`data-plugin` 打标、引用计数清理。
  - `dsh.client.inject` 声明 `@deepseek-ai/dsh-client-ui-settings-general`（`settings.section` 与图标槽）、`@deepseek-ai/dsh-client-ui-settings`（`configForms`）与 `@deepseek-ai/dsh-client-ui-plugin-manager`（插件页槽）。

## 结构

| 文件 | 职责 |
| --- | --- |
| `lib/index.js` | Cordis 入口、版本门（五个常量 + `classifyDshVersion`）、配置归一化、注册渲染器 |
| `lib/renderer.js` | 每轮流状态机：节流、心跳、流失败兜底、`end` 收尾 |
| `lib/format.js` | 活动快照 → 卡片 GFM markdown：工具标签/摘要、耗时、最近步骤 |
| `client.js` | 插件页行配置表单 + 设置页 + 启用引导（手写 lazy-CJS bundle） |
| `cordis.patch.yml` | 插入插件行 `dsh-im-progress-card` 与默认配置 |
| `test/render.test.js` | 格式化与渲染状态机测试 |
| `test/manifest.test.js` | 包声明、版本门四处同源、apply 行为守卫 |
| `test/client.test.js` | 行配置表单校验/写入、启用引导、slot 注册与样式 |

## 版本门与发布线

- 只服务 DSH `>=0.4.0-alpha.1 <0.4.1`，范围外保持 inert：`applyForVersion` 警告后直接返回，不注册渲染器。
- 四处同源：`package.json#dshCompatibility` / `engines.dsh`、`install.sh` 的五个常量、`lib/index.js` 的五个常量；已逐版本核对 `0.4.0-alpha.1`、`0.4.0-rc.1`。跨线只改常量，判定逻辑不动。

## 启用前提

- 插件只注册渲染器；机器人必须在 `access.dispatch.output` 指定 `progress-card` 才会生效。机器人记录由 `@deepseek-ai/dsh-im-connector` 保存在 `im_connector` 存储域，本插件不改写它。
- 当前机器人页面表单只暴露预设 / provider / model / cwd；`output`、`restrict` 等字段可能在页面编辑时被覆盖，这是宿主侧限制。
- `cua_run_code` 由 CUA 插件按 agent 自身作用域注册，`dispatch.restrict` 无法隐藏；本插件不再附带任何工具 guard。

## 安装与发布

- 本机开发：`./install.sh` 走 `link:` 挂载；`./uninstall.sh` 移除。装进 profile 后需重启 dsh web。
- npm 包名 `dsh-im-progress-card` 于 2026-12-28 查询未占用；首发 `0.1.0` 走仓库根 `AGENTS.md` 的 OIDC 流程：先发占位版本 `0.0.1`，配置 trusted publisher（`zhaoliang233/dsh-plugins`、`release.yml`），再推 tag `dsh-im-progress-card-v0.1.0`。
- 打包白名单由 `scripts/check-pack.js` 精确断言；`install.sh`、`test/`、`AGENTS.md`、`scripts/` 不进入 npm 包。
