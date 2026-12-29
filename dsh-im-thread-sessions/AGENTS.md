# dsh-im-thread-sessions 技术说明

**`2026-12-29` 插件页迭代（未发布）**：新增 `icon.svg`、`meta.detail` + `docs/DETAIL.md`/`DETAIL.zh.md`；新增 `client.js` 启用引导与 `dsh.client` 声明（`platform: web`、`inject: ['@deepseek-ai/dsh-client-ui-plugin-manager']`）。单测 14/14、`publish:check` 通过。

## 契约

- Host 半体：`inject: ['im']`，不导出 `Config`（无配置项）。浏览器半体 `client.js` 只在插件页注册 `plugins.bundle.activation`（key `dsh-im-thread-sessions`）启用引导，不改路由与会话。在 `apply` 中监听 `im/message` waterfall：`ctx.on('im/message', (event, next) => router.handle(event, next))`，注册顺序在 `session-commands`（`prepend: true`）之后、宿主内置分派（`unhandled`）之前。
- 只处理**话题线程子聊天**里的已寻址消息：`message.chat.ref.type === 'thread'` 且 `chat.parent` / `chat.rootMessage` 存在、`!message.sender.self`、`message.addressed`、`event.source.dispatch` 存在。其余消息一律 `next()` 交回后续监听器（内置分派或忽略）。
- 话题会话 key 为 `im:thread:<chat.key>`（如 `im:thread:lark:cli_x|oc_group#om_root`）；同话题消息天然落到同一会话，不同话题各自独立。
- 会话 `owner` 取 `dispatcher`：这样现有 `dsh-im-session-commands` 的默认 `resettable: ['dispatcher']` 可直接让 `/new`、`/clear` 重置话题会话。宿主对分派会话的特判还要求 key 以 `im:dispatcher:` 开头（`dispatcherSourceId`），话题 key 不匹配，因此不会继承分派会话跨聊天的发送权限；`effectiveSource` 走普通 `admittingSource` 分支。
- 会话组合取自 `event.source.dispatch` 的 `agentPreset` / `provider` / `model` / `cwd` / 可选 `restrict`，`chat` 设为话题子聊天键，`output` 取自 `dispatch.output`（与机器人分派会话一致，因此进度卡片等渲染器也会生效）。投递用 `event.deliver(sessionId, { mode: dispatch.delivery, media: true, header })`，header 与内置分派相同：`<im-chat key="…" source="…" type="thread" />`（属性值做 & < > " 转义）。
- 幂等与漂移：投递前用 `sessions.deliveredTo(key, message.key)` 命中已投递代次则直接返回该会话；`ensure` 前比较已有记录的 `composition`，不同则先 `reset(key, 'thread-sessions:composition', { expectedGeneration })`。同一 key 的 ensure/reset 由插件内队列串行化。
- 会话默认 `chat` 是话题子聊天，`im_*` 工具与命令插件按默认 chat 解析目标；`im_reply` 默认发回该话题，飞书适配器对 thread chat 使用 `reply_in_thread`。

## 结构

| 文件 | 职责 |
| --- | --- |
| `lib/index.js` | Cordis 入口、版本门（五个常量 + `classifyDshVersion`）、`applyForVersion` 注册监听 |
| `lib/router.js` | 话题判定、会话键、组合映射、header、`createThreadRouter` |
| `cordis.patch.yml` | 插入插件行 `dsh-im-thread-sessions`（无配置） |
| `client.js` | 插件页启用引导（手写 lazy-CJS bundle） |
| `test/router.test.js` | 路由、组合、幂等、透传分支的单元测试 |
| `test/manifest.test.js` | 包声明、版本门四处同源、apply 行为守卫 |
| `test/client.test.js` | 启用引导与 slot 注册 |

## 版本门与发布线

- 只服务 DSH `>=0.4.0-alpha.1 <0.4.1`，范围外保持 inert：`applyForVersion` 警告后直接返回，不注册监听。
- 四处同源：`package.json#dshCompatibility` / `engines.dsh`、`install.sh` 的五个常量、`lib/index.js` 的五个常量；已逐版本核对 `0.4.0-alpha.1`、`0.4.0-rc.1`。跨线只改常量，判定逻辑不动。

## 启用前提与限制

- 飞书群机器人默认只有 `im:message.group_at_msg:readonly`，平台只推送 `@机器人` 的消息；因此话题里每条消息都需要 `@机器人`。若后续给应用加上“接收群聊所有消息”权限，需要另加“话题内未 @ 的消息也路由”的开关（当前 `!addressed` 直接 `next()`）。
- 私聊没有话题概念，仍走机器人原本的分派会话；普通群里基于消息建的话题线程同样会被当作 thread chat 处理。
- 话题会话与内置分派会话一样不在 `workspace.attachSession` 里登记（宿主侧现状）；工作区归组与 IM 消息来源的兜底标题由独立插件 `dsh-im-session-organizer` 补（用 `im.sessions.hosted()` 识别直接托管会话，不依赖本插件）。

## 安装与发布

- npm 包名 `dsh-im-thread-sessions` 于 2026-12-28 查询返回 E404，未被占用；同日首发 `0.1.0`（占位版本发布后配 `npm trust github dsh-im-thread-sessions --file release.yml --repository zhaoliang233/dsh-plugins --allow-publish`，再推 tag `dsh-im-thread-sessions-v0.1.0` 走 OIDC；registry 版本、SLSA provenance、GitHub Release 与 tag 命名空间四项核对通过）。
- 本机开发：`./install.sh` 走 `link:` 挂载；`./uninstall.sh` 移除。装进 profile 后需重启 dsh web。
- 首次发布按仓库根 `AGENTS.md` 的 OIDC 流程：先发占位版本 `0.0.1`，配置 trusted publisher（`zhaoliang233/dsh-plugins`、`release.yml`），再推 tag `dsh-im-thread-sessions-v0.1.0`。
- 打包白名单由 `scripts/check-pack.js` 精确断言；`install.sh`、`test/`、`AGENTS.md`、`scripts/` 不进入 npm 包。
