![起号工作台封面](./assets/cover.jpg)

# 起号工作台 (Qihao Workbench)

> 轻量开源、无需注册登录、自带 API Key（BYOK）与 WorkBuddy 本地反代适配的自媒体选题与创作工作台。

[![License: MIT](https://img.shields.io/badge/License-MIT-d6bafb.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-8fe3b8.svg)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev/)

## 为什么做这个版本？

传统的自媒体工具动辄需要注册账号、绑定手机号、做冗长问卷，或者依赖作者维护的公共 API Key。  
**起号工作台（轻量开源版）** 回归工具本质：

- **零账号、零后端数据库**：打开即用，所有方向定位、选题池、内容草稿均保存在你的浏览器 `localStorage`，支持一键导出/导入 JSON 备份。
- **纯 BYOK（Bring Your Own Key）**：不内置、不依赖公共 API Key，支持任意 OpenAI 兼容接口（DeepSeek、阿里云百炼、OpenAI、OpenRouter、Ollama 等）。
- **极简三步流**：
  1. **定方向**：一句话描述经历/想法，AI 提炼 3 个落地方向，或 1 分钟直接手填。
  2. **找选题**：按切入角度（避坑 / 实操 / 复盘 / 工具效率 / 反常识等）+ 关键词批量出题，收藏进选题池随时筛选。
  3. **写内容**：支持 `图文笔记` / `口播脚本` / `实拍视频` 三种形式，一次输出 3 个备选标题、黄金开头、完整正文/分镜、互动结尾和 `#标签`，支持一键 AI 润色、复制全文与导出 Markdown。
- **WorkBuddy 本地反代原生适配**：内置零依赖本地反向代理转发层（`/api/proxy/*`），自动探测常见本地反代端口并解决浏览器 CORS 跨域问题。

---

## 快速开始

需要 **Node.js 20+**。

### 1. 开发模式启动（自带本地反代转发）

```bash
git clone https://github.com/Newdvn2025/qihao-workbench.git
cd qihao-workbench
npm install
npm run dev
```

打开浏览器访问 `http://127.0.0.1:5173`，点击右上角 **「配置 API Key」** 即可开始。

### 2. 生产构建并启动本地服务

```bash
npm run build
npm start
# 默认监听 http://127.0.0.1:4173
```

---

## WorkBuddy 反向代理接入指南

> 说明：本工作台内置的是**本地防跨域转发代理（`/api/proxy`）**，可将你的请求安全转发到本机运行的 WorkBuddy 反代网关或任意 OpenAI 兼容 API。使用 WorkBuddy 额度时，请先在本机运行对应的 WorkBuddy OpenAI 反代工具（如 `workbuddy2api`、`WorkBuddy-Switch2api`、`proxy-hub` 等）。

### 方式一：自动探测本地反代（零配置）

1. 启动你的本机 WorkBuddy 反代工具（常见端口如 `8787`、`8788`、`7863`、`8080`、`3000`）。
2. 启动本工作台（`npm run dev` 或 `npm start`）。
3. 点击右上角 **「配置 API Key」**，工作台会自动并行探测本机反代端口，点击 **「一键接入」** → **「拉取可用模型」** → **「保存配置」** 即可直接使用。

### 方式二：通过 `.env` 或启动环境变量注入 Token

复制 `.env.example` 为 `.env`，填入你的 WorkBuddy 反代地址与 Token：

```bash
cp .env.example .env
```

或在 WorkBuddy 中直接带环境变量启动（Token 仅留存在本地 Node 进程中，不会暴露到前端浏览器）：

```bash
WORKBUDDY_PROXY_URL=http://127.0.0.1:8787/v1 \
WORKBUDDY_TOKEN=your_workbuddy_token \
WORKBUDDY_MODEL=deepseek-chat \
npm start
```

同样支持标准环境变量 `OPENAI_BASE_URL`、`OPENAI_API_KEY`、`OPENAI_MODEL`。

---

## 支持的模型服务商（BYOK）

| 服务商 | 默认 Base URL | 推荐模型 |
| --- | --- | --- |
| **WorkBuddy / 本地反代** | `http://127.0.0.1:8787/v1`（自动探测） | 点击「拉取可用模型」选择 |
| **DeepSeek** | `https://api.deepseek.com/v1` | `deepseek-chat` |
| **阿里云百炼 (Qwen)** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-4o-mini` |
| **OpenRouter** | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` |
| **自定义兼容接口** | 任意 OpenAI `/v1` 地址（Ollama / One API 等） | 自定义 |

---

## 纯静态部署（GitHub Pages / Cloudflare Pages / Vercel）

本项目可直接打包为纯静态站部署，无需服务器：

- **构建命令**：`npm run build`
- **输出目录**：`dist`

在纯静态环境下，工作台会自动切换为**浏览器直连模式**，用户只需在页面内填写支持 CORS 的 OpenAI 兼容 API（如 DeepSeek、OpenRouter 或自建允许跨域的反代地址）即可免费使用。

## 隐私与安全

- 本项目无任何埋点、统计或第三方后端上传。
- 你在浏览器填写的 API Key 与创作内容仅保存在本机 `localStorage`。
- 本地启动脚本默认只监听 `127.0.0.1`，不对外网暴露端口，不打印用户密钥。

## License

[MIT](./LICENSE)
