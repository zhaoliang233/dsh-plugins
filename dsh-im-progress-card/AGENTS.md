# dsh-im-progress-card 技术说明

## 契约

- Host-only bundle，向 `ctx.im.outputs` 注册一个 `ImOutputRenderer`（默认 id `progress-card`）。分派会话只有在 `spec.output` 等于该 id 时才会被宿主驱动 `begin → update → end`；入口在 `lib/index.js`，`inject: ['im']`。
- 渲染器只使用 `ImActivity`（读取 `text` / `tool` 段，忽略 `reasoning`）、`ImOutputIO.stream` / `send` 与 `ctx.im.markdown.parse`，不 import DSH 内部包，卡片元素全部由 markdown 解析结果组成。
- 回合结束时若该轮没有成功的 `im_reply` / `im_send` / `im_send_file` 调用，卡片会把最后一段文本作为兜底回复；通过 `im_*` 发布过时不重复。
- 不导出 `Config` schema：配置在 `apply` 时一次性读取，改配置需要重新加载插件。插件对象同时用默认导出（Loader 读取 `name` / `inject` / `apply`）与具名导出（测试读取常量）。

## 结构

| 文件 | 职责 |
| --- | --- |
| `lib/index.js` | Cordis 入口、版本门（五个常量 + `classifyDshVersion`）、配置归一化、注册渲染器 |
| `lib/renderer.js` | 每轮流状态机：节流、心跳、流失败兜底、`end` 收尾 |
| `lib/format.js` | 活动快照 → 卡片 GFM markdown：工具标签/摘要、耗时、最近步骤 |
| `cordis.patch.yml` | 插入插件行 `dsh-im-progress-card` 与默认配置 |
| `test/render.test.js` | 格式化与渲染状态机测试 |
| `test/manifest.test.js` | 包声明、版本门四处同源、apply 行为守卫 |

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
