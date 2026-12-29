# dsh-im-session-organizer 技术说明

## 契约

- Host-only 插件，`inject: ['im']`，不导出 `Config`、无 client bundle。`lib/index.js` 负责版本门与注册监听，`lib/organizer.js` 负责归组与命名。
- 生效条件：`session/created(session)` 或 `session/event(session, event)` 里的会话必须由 IM 直接托管 —— 用 `ctx.im.sessions.hosted(session.id)` 精确判断当前代次，**不要用 `of()`**（它会沿子代理父链匹配，子代理不应挂进工作区）。
- 工作区归属只改 `workspace.sessionIds`，不改会话 `cwd`。`workspaceRegistry` 通过 `ctx.get('workspaceRegistry')` 运行时取（只在 web-app 组合里挂载）：用 `registry.resolveBySession(sessionId)` 判断已有归属并跳过（尊重手动拖放），未归属时 `await registry.findByMainDirectory(cwd)`（内部 `realpath` 规范化、按 registry/sidebar 顺序返回）取第一个候选，再 `await candidate.attachSession(sessionId)`。无匹配、cwd 为空、并发抢占或 registry 缺失都只记日志/跳过，不抛错；`attachSession` 在会话尚未落盘时会失败，所以除启动回填外，还要在 `session/created` 与首条 `user/message` 时再尝试。`workspaceRegistry` 初始化是异步的（apply 时可能还没 ACTIVE），所以 `applyForVersion` 另注册 `ctx.inject(['workspaceRegistry'], ...)`，就绪后调用 `reconcileWorkspaces()` 重跑已有记录的归组；headless 无此服务时回调不执行，标题回填不受影响。
- 标题格式硬约束：DSH 持久化校验只允许 `session/title.messageSeqs` 引用更早的人类 `user/message`（`source.kind === 'user'`），且 `source.kind === 'user'` 的标题必须 `messageSeqs: []`。IM 消息来源固定为 `source.kind: 'im'`，绝不能写进 `messageSeqs`，否则重启加载会话时报 `SessionFormatError: session/title messageSeqs must cite distinct earlier human user/message events`，会话被判损坏。本插件所有 `session/title` 一律写成 `{ title, messageSeqs: [], source: { kind: 'user' } }`。
- 标题只做**首次命名一次**：会话状态 `{ pending, active, fallbackTitle }` 仅存在于内存，不落盘、不建任何文件。只有「首次收到 IM 文字消息且当前无标题」时才写兜底并登记一次模型命名；已有任何标题（包括手动改名、旧会话标题、旧版 `fallback`/`provider` 标题）一律不动。模型结果回来前若检测到标题已被改成非本插件兜底标题（`session/title` 事件来源为 `user` 且标题不等于 `state.fallbackTitle`），立即取消 pending 并 abort 在途调用；结果写入前再核对一次。之后的新 IM 消息看到已有标题直接返回，不再刷新、不再调用模型。
- 兜底标题：会话没有任何标题时，对 IM 消息正文按 DSH 兜底算法写入 `{ title, messageSeqs: [], source: { kind: 'user' } }`：去掉 `<im-chat/>` / `<im-message>` 外壳、解码实体、去开头 `@` 提及、折叠空白，取前 5 个空白分隔词，按 UTF-8 截断到 40 字节（默认 `fallbackMaxWords: 5`、`fallbackMaxBytes: 40`）。
- 模型标题（复用 DSH 标题 provider）：DSH 的 `sessionTitleUserMessageOf()` 只接受 `source.kind === 'user'`，而 `dsh-im` 投递固定为 `source: { kind: 'im', form: 'relay' }`，所以内核标题流程不会纳入 IM 消息。插件不改内核消息来源，也不另注册 provider（该服务只允许一个）；只在首次命名时通过 `ctx.get('sessionTitle')?.registration?.provider` 能力探测并直接调用**当前已注册**的 provider（本机为 `session-title-all-prompts-llm`），忽略 provider 的 `automatic` 模式，任何 provider 都只调用一次。请求形状与 `dsh-session-title` 的 `runProvider` 一致：`{ session, messages: [{ seq, text }], route?: { provider, model }, currentTitle?: snapshot, signal }`；`messages` 由本插件按 `user/message` 事件（`source.kind === 'im'`）从会话日志收集到 `throughSeq`，正文用 `textFromImContent()` 清洗；`route` 取主请求 `request/header` 的 `config.provider/model`；`currentTitle` 取 `titleService.get(session)` 快照（此时是本插件刚写的兜底标题）。provider 结果按 `validateProviderTitle()` 校验（标题 UTF-8 截断，`messageSeqs` 必须是请求消息的递增子序列，`model` 若含必须非空）。**provider.generate 会向传入的 session 追加 `session/title-llm-request`，其 `messageSeqs` 引用 IM 消息同样非法**：因此传给 provider 的是影子会话 `{ id: session.id, append: () => {} }`，吞掉该审计事件；真实会话只写合法的 `{ title, messageSeqs: [], source: { kind: 'user' } }`。
- 触发与并发：IM `user/message` 在 `queueMicrotask` 里处理（先归组；无标题时写兜底并登记 `pending = { throughSeq }`）；`request/header` 事件（`event.seq > pending.throughSeq`）或缓存 header 时的主 `llm/stream`（`onMainRequest`：无 `purpose`、route 匹配 `session.requestHeader().config`、`ctx.get('agents').turnBoundaryOf(session).lastStepBoundary.kind === 'start'`）触发 `startPending()`。`session/title` 事件若在 pending/active 期间出现且不是本插件的兜底标题（手动改名等），调用 `cancelPending()` 清 pending、abort 在途调用。`session/disposed` 清理状态；`ctx.effect` 负责 `dispose()` 中止全部调用。`session/created` 只负责归组工作区，不读历史、不补标题；`reconcileExisting()` 只做工作区回填。
- 能力探测失败保持降级：`workspaceRegistry` 不存在或方法缺失（如 headless profile）只跳过归组；`titleService.registration.provider.generate` 不可用或调用失败/超时只保留兜底标题并记 warn，不影响对话；`im.sessions.hosted/get`、`session.readEvents` 缺失时安全跳过。不读写任何插件外文件。

## 结构

| 文件 | 职责 |
| --- | --- |
| `lib/index.js` | Cordis 入口、版本门（五个常量 + `classifyDshVersion`）、注册监听与启动回填 |
| `lib/organizer.js` | 纯函数（正文提取、兜底标题、provider 结果校验）与 `createImSessionOrganizer`（归组、标题 pending/active 状态机）、`attachToWorkspace`、`hostedImRecord` |
| `cordis.patch.yml` | 插入插件行 `dsh-im-session-organizer`（无配置） |
| `test/organizer.test.js` | 正文/标题、归组匹配、首次消息命名一次、后续消息不刷新、手动改名取消命名、用户标题钉住、provider 失败降级、无标题服务与 dispose 的单测 |
| `test/manifest.test.js` | 包声明、版本门四处同源、监听注册守卫 |
| `scripts/check-pack.js` | npm 打包白名单断言 |

## 版本门与发布线

- 只服务 DSH `>=0.4.0-alpha.1 <0.4.1`，范围外 `applyForVersion` 警告后返回 false、不注册任何监听。
- 四处同源：`package.json#dshCompatibility` / `engines.dsh`、`install.sh` 的五个常量、`lib/index.js` 的五个常量；逐版本核对清单目前只有 `0.4.0-rc.1`（本机与源码契约均只在该版本上验证）。跨线只改常量，判定逻辑不动。

## 安装与发布

- npm 包名 `dsh-im-session-organizer` 于 2026-12-29 查询返回 E404，未被占用；同日首发 `0.1.0`（占位版本 `0.0.1` 发布后配 `npm trust github dsh-im-session-organizer --file release.yml --repository zhaoliang233/dsh-plugins --allow-publish`，再推 tag `dsh-im-session-organizer-v0.1.0` 走 OIDC；registry 版本、SLSA provenance、GitHub Release 与 tag 命名空间四项核对通过）。
- 本机开发：`./install.sh` 走 `link:` 挂载；`./uninstall.sh` 移除；装进 profile 后需重启 dsh web。
- `install.sh`、`test/`、`AGENTS.md`、`scripts/` 不进 npm 包。

## 已知边界

- 只按主目录精确匹配，不做父子目录回退；多个同路径工作区归第一个（registry 顺序），之后手动移动不会被拉回。
- 未命名的旧会话不会在打开时补标题，要等它收到新的 IM 文字消息才按首次消息命名一次；插件启动本身不唤醒/恢复会话。
- 只做首次命名，不做持续自动刷新；`dsh web` 重启或会话重新加载不会触发重新命名，已有标题（含旧会话标题）不会覆盖；打开未命名旧会话也不会自动补标题，要等它收到新的 IM 文字消息才按首次消息命名一次。
- 模型标题直接复用当前注册 provider 的私有 `registration` 字段（能力探测失败即退回兜底）；`provider.generate` 的接口形状随 DSH `0.4.0` 线核对。
- 调试约束：不要通过 `SIGUSR1` / Node inspector 对正在运行的 `dsh web` 进程做全局 monkey patch，更不要 `delete` 或改写 `console.*`、`process.stdout/stderr`、`Session.prototype` 等核心对象——同一进程的所有会话会一起受影响（例如删掉全局 `console.warn/error` 会让 OpenAI SDK 的 `logger[level].bind(logger)` 直接报 `Cannot read properties of undefined (reading 'bind')`）。文件改动需重启 `dsh web` 才生效；需要临时保护数据时先备份、直接修复磁盘数据并验证，或安排可控重启。只读诊断（读日志缓冲、校验会话文件）可以接受。
