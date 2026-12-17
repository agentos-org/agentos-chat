# AgentOS Chat

[English](README.md)

AgentOS Chat 是连接 AgentOS Gateway 的 AI 聊天客户端，可在浏览器中运行，也可作为 Vitul 桌面应用或 AgentOS 应用运行。前端使用 React 和 TypeScript 开发，通过 AgentOS TypeScript SDK 连接网关。

## 功能

- 新建、切换、重命名和删除会话。聊天记录和图片附件保存在本地。
- 从网关选择支持流式 Chat Completions 的模型。回复以 Markdown 格式实时显示，可随时停止生成。应用会在相应数据可用时显示推理过程和上下文用量。
- 所选模型支持图片输入时，可通过 `+` 按钮添加图片。每条消息最多添加 4 张，每张不超过 5 MB。
- 在设置中查看 AgentOS 工具状态。所选模型支持工具调用且搜索工具正在运行时，模型可使用网页搜索。
- 界面可选择英文或简体中文，主题可选择浅色或深色。语言和主题均可跟随系统。

## 开发运行

需要 Node.js 22.13 或更新版本、pnpm 12.14.0，以及已启动并配置兼容聊天模型的 AgentOS Gateway。开发桌面版还需要 Rust 和对应平台的原生构建工具。

```sh
pnpm install
```

运行 `pnpm dev` 启动浏览器版，然后打开 [http://localhost:1420](http://localhost:1420)。运行 `pnpm vitul dev` 启动桌面版，该命令会自动启动 Vite。

默认网关地址为 `http://localhost:8888`。如需更改地址，在启动应用前将 `.env.example` 复制为 `.env.local`，并设置 `VITE_AGENTOS_GATEWAY_URL`。可通过设置旁的连接状态菜单重新连接网关。

按 `Enter` 发送消息，按 `Shift+Enter` 换行。

## 构建

| 命令 | 用途 |
| --- | --- |
| `pnpm check` | 运行 TypeScript 类型检查。 |
| `pnpm build` | 执行类型检查，并将 Web 前端构建到 `dist/`。 |
| `pnpm vitul build` | 使用原生工具链构建桌面应用。 |
| `pnpm vitul agentos validate` | 验证 AgentOS 应用配置。 |
| `pnpm vitul build --target agentos` | 构建 AgentOS `.agt` 安装包，需要 Docker。 |
