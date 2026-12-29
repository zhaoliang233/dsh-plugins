# dsh-im-progress-card

给 DSH 的 IM 托管会话注册「执行进度」输出渲染器：在飞书聊天里用一条原位更新的流式卡片显示当前动作、最近工具调用与耗时，回合结束时收尾为完成 / 已停止 / 出错。最终答复仍由 `im_reply` / `im_send` 发出。

## 要求

- DSH：`>=0.4.0-alpha.1 <0.4.1`
- Node.js：`>=20`

## 安装与卸载

安装（会改变 bundle 列表，需要重启 `dsh web` 并刷新页面）：

```bash
dsh plugin --profile web add dsh-im-progress-card
```

升级到指定版本：

```bash
dsh plugin --profile web add dsh-im-progress-card@0.1.0
```

卸载：

```bash
dsh plugin --profile web remove dsh-im-progress-card
```

源码开发可在插件目录执行 `./install.sh` / `./uninstall.sh`。

## 使用

把要启用进度卡片的 IM 机器人的 `access.dispatch.output` 设为 `progress-card`，该机器人后续收到的消息就会附带进度卡片。当前 DSH 的机器人编辑页面尚未暴露 `dispatch.output` 字段，需要通过机器人记录或 `ctx.imConnector.update` 设置；修改后下一条消息生效。

- 每轮只在开始时创建一条卡片，之后原地更新（默认每 2 秒一次，空闲时每 5 秒刷新耗时），不会为每条进度刷屏。
- 卡片内容包括：状态与用时、工具调用次数、当前动作（没有运行中的工具时显示「正在思考下一步…」）、最新文本摘要（最多 200 字）、最近 6 次工具调用及其成功/失败/进行中状态。
- 回合结束时收尾为「执行完成 / 已停止 / 执行出错」。如果该回合没有成功调用过 `im_reply` / `im_send` / `im_send_file`，会把最后一段模型文本作为兜底回复放进卡片。

## 配置

打开「设置 → IM 执行进度卡片」，或「插件 → 已安装 → IM 执行进度卡片 → 包含的组件 → 配置」，两处是同一个表单，可以直接编辑并保存下面的字段（保存后热生效，无需重启）。也可以直接改插件行（[cordis.patch.yml](cordis.patch.yml)）里的同名配置项：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `rendererId` | `progress-card` | 注册的渲染器 id，需与机器人的 `access.dispatch.output` 一致（`none` 为保留值） |
| `maxSteps` | `6` | 卡片里保留的最近工具调用条数 |
| `throttleMs` | `2000` | 两次卡片更新的最小间隔（毫秒，最小 300） |
| `tickMs` | `5000` | 没有新事件时刷新耗时的间隔（毫秒，最小 1000） |

## 注意

- 平台需要支持流式消息更新；飞书卡片模式默认开启。流式通道打开失败时，会在回合结束时发送一次最终卡片。
- 卡片只显示最新文本的前 200 字，不展示完整推理过程。
- 插件只读取 `ctx.im` 的活动快照并注册渲染器，不修改会话、工具或机器人配置。
