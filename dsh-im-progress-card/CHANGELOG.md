# 变更记录

## 0.2.0（2026-12-29）

- 修复设置菜单「IM 执行进度卡片」图标与文字不对齐：`settings.section.icon` 组件直接返回图标元素，去掉多余的 `<span>` 包装（壳层 flex 容器内的继承行高导致图标上移）。

### 新增

- 导出 `Config` schema（四个字段 volatile），配置可由 DSH 配置表单编辑并在改动时热生效。
- 新增 `client.js`：插件页行配置表单（`plugins.row.config`）与启用引导（`plugins.bundle.activation`）；`dsh.client` 声明 web 平台。
- 插件页元数据补充中英 `docs/DETAIL*.md` 与 `meta.detail`。
- 新增设置菜单里的独立设置页「IM 执行进度卡片」（`settings.section`，id `im-progress-card`、order 150，含 `settings.section.icon`），与插件页行配置共用同一份 Host 配置表单。
- 表单改用官方 primitives 的 `SettingsForm` / `SettingsFormModel` / `SettingsValueField`；修复样式表新建时未写入 CSS 文本导致的裸表单问题。
- `dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-settings-general` 与 `@deepseek-ai/dsh-client-ui-settings`。

## 0.1.1（2026-12-28）

- 没有正在运行的工具时，「当前」显示「正在思考下一步…」，不再重复上一条已完成步骤。

## 0.1.0（2026-12-28）

- 首个版本：注册 IM 输出渲染器 `progress-card`，在飞书聊天中流式展示当前动作、最近工具调用与耗时。
- 回合结束时收尾为完成 / 已停止 / 出错；未通过 `im_*` 发布时把最终文本放进卡片兜底。
- 提供 `maxSteps`、`throttleMs`、`tickMs` 配置项；流式通道不可用时退回为结束时发送一次卡片。
