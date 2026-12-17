# AgentOS Chat

[简体中文](README-zh_CN.md)

AgentOS Chat is an AI chat client for the AgentOS Gateway. It runs in a browser, as a Vitul desktop app, or as an AgentOS app. The React and TypeScript frontend uses the AgentOS TypeScript SDK to connect to the gateway.

## Features

- Create, switch between, rename, and delete conversations. Chat history and image attachments are stored locally.
- Choose a model from the gateway that supports streaming Chat Completions. Replies stream as Markdown, and you can stop generation at any time. The app shows reasoning and context usage when available.
- Use the `+` button to attach images when the selected model supports image input. Each message supports up to four images, at most 5 MB each.
- View AgentOS tool status in Settings. The model can use web search when it supports tool calls and the search tool is running.
- Choose English or Simplified Chinese and a light or dark theme, or follow the system settings.

## Development

You need Node.js 22.13 or later, pnpm 12.14.0, and a running AgentOS Gateway with a compatible chat model configured. For desktop development, you also need Rust and the native build tools for your platform.

```sh
pnpm install
```

Run the browser version with `pnpm dev` and open [http://localhost:1420](http://localhost:1420). To run the desktop version, use `pnpm vitul dev`, which starts Vite automatically.

The gateway defaults to `http://localhost:8888`. To use another address, copy `.env.example` to `.env.local` and set `VITE_AGENTOS_GATEWAY_URL` before starting the app. To reconnect, open the connection status menu next to Settings.

Press `Enter` to send a message and `Shift+Enter` to insert a line break.

## Build

| Command | Purpose |
| --- | --- |
| `pnpm check` | Run the TypeScript type checker. |
| `pnpm build` | Type-check and build the web frontend into `dist/`. |
| `pnpm vitul build` | Build the desktop app using the native toolchain. |
| `pnpm vitul agentos validate` | Validate the AgentOS app configuration. |
| `pnpm vitul build --target agentos` | Build the AgentOS `.agt` package. This requires Docker. |
