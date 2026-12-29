# 变更记录

## 0.2.0（2026-12-29）

### 新增

- 新增 `client.js` 启用引导（`plugins.bundle.activation`），`dsh.client` 声明 web 平台与插件管理 UI 依赖。
- 插件页元数据：`icon.svg`、`meta.detail` 与中英 `docs/DETAIL*.md`。

## 0.1.0

- 初始版本：监听 `im/message`，把话题线程子聊天（如飞书话题）里 `@机器人` 的消息路由到按话题隔离的托管会话（`im:thread:<chat key>`），组合与投递配置沿用机器人 `access.dispatch`，其余消息仍交给内置分派会话。
