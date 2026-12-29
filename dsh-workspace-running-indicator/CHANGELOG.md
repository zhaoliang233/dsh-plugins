# 变更记录

## 0.5.0 - 2026-12-29

### 新增

- 插件页元数据：`icon.svg`、`meta.detail` 与中英 `docs/DETAIL*.md`。
- 新增 `localStorage` 开关（默认开启），同时提供「设置 → 通用 → 常规」里的一行开关（`settings.general.item`，order 130）与插件页「设置」标签开关（`plugins.bundle.settings`）；关闭后清空指示器。
- `inject` 增加 `slots`；client bundle 引入官方 `Switch`（requiring `react` 与 `@deepseek-ai/dsh-client-ui-primitives`），`dsh.client.inject` 声明 `@deepseek-ai/dsh-client-ui-plugin-manager` 与 `@deepseek-ai/dsh-client-ui-settings-general`。

## 0.4.1 - 2026-12-28

### 变更

- 补验 DSH `0.4.0-rc.1`，将 `0.4.0-rc.1` 加入已验证版本清单（保留 `0.4.0-alpha.1`），兼容范围不变。
- rc.1 核对 `uiSession:sessionStatus` 与 `sidebar.workspaces` 行标记仍在；隔离启动图、样式与 13 个工作区行渲染正常；单测 26/26。

## 0.4.0 - 2026-12-25

### 变更

- **跨到 `0.4.0` 发布线**：兼容线从 `>=0.3.0-alpha.1 <0.3.1` 整体换成 `>=0.4.0-alpha.1 <0.4.1`，逐版本核对 `0.4.0-alpha.1`；`0.3.0` 及更早版本留在 `0.3.x`，范围外继续 inert。
- `uiSession.sessionStatus` 的关联服务键改为冒号形式，动态注入更新为 `['uiSession', 'uiSession:sessionStatus']`，属性读取保持 `ctx.uiSession.sessionStatus`。隔离宿主启动图与样式正常、13 个工作区行可渲染；单测 26/26。

## 0.3.0 - 2026-12-15

### 变更

- **跨到 `0.3.0` 发布线**：兼容线从 `>=0.2.3-alpha.2 <0.2.4` 整体换成 `>=0.3.0-alpha.1 <0.3.1`，逐版本核对 `0.3.0-rc.1`；`0.2.3` 及更早版本留在 `0.2.x`，范围外继续 inert。
- 契约复核：`uiSession.sessionStatus`、`sidebar.workspaces` 未变；在隔离拷贝的真实数据上用探针 `sessionStatus.mark(unread)` 验证：收起工作区行显示 `data-dsh-workspace-state="done"`、展开会话行 `data-state="done"`（未读）。业务代码未改。单测 26/26。

## 0.2.0 - 2026-11-26

- **跨到 `0.2.3` 发布线**：兼容线从 `>=0.2.2-alpha.3 <0.2.3` 整体换成 `>=0.2.3-alpha.2 <0.2.4`，逐版本核对 `0.2.3-alpha.2`；`0.2.2` 及更早版本留在 `0.1.x`，范围外继续 inert。
- **适配 0.2.3 的 `uiSession.sessionStatus` 独立服务**：动态注入改为 `['uiSession', 'uiSession.sessionStatus']`，避免未注入时读取抛错；缺服务时仍降级为 `sessions.list` 的 running。
- 契约复核：工作区行结构、5 个 `sidebar.workspaces` 子 slot、`subagentCatalog` 投影均未变；新增 `completionFailed` 字段本插件按原规则忽略。

## 0.1.0

首个版本。

- 侧边栏工作区收起时，在标题行尾显示该工作区最值得注意的会话状态：等待处理（审批 / 审阅计划 / 回答）、进行中、已完成待查看；状态消失后自动隐藏。
- 工作区展开时保持 DSH 原生呈现，本插件不介入会话行的状态提示。
- 未分组桶同样适用；归档会话不计入。
- 指示器与 DSH 原生会话状态点同款：转圈 14px、圆点 10px，颜色与动画节奏一致。
- 同一工作区多个会话同时有状态时，按「等待处理 > 进行中 > 已完成待查看」只显示最高优先级的一个，顺序与 DSH 会话行一致。
- 鼠标移入工作区行时指示器整个消失，hover 高亮、展开箭头、行尾按钮与整行点击展开/收起完全回到原生表现。
- 尊重系统「减少动效」设置，与原生一致地停转并固定成一段静态弧。
- 侧边栏结构或客户端服务形状不符时保持 inert（fail closed）。
