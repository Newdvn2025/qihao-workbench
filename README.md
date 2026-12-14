# 起号工作台（轻量开源版）

一个**无需注册登录、不依赖公共 API Key、开箱即用**的轻量级自媒体选题与内容创作工作台。

- **极简三步流**：`定方向（1分钟快填）` → `找选题（AI 策划 + 选题池）` → `写内容（一键成稿 + 润色 + 导出）`
- **纯 BYOK（自带密钥）**：支持 DeepSeek、阿里云百炼、OpenAI、OpenRouter 及任意 OpenAI 兼容接口，密钥与数据仅存本机浏览器 `localStorage`。
- **WorkBuddy 本地反代适配**：支持在 WorkBuddy 中直接启动，自动探测本机 WorkBuddy 反代端口（`127.0.0.1:8787` / `8788`）或读取启动环境变量，通过内置 `/api/proxy` 转发，免配置、无 CORS 跨域问题。

## 快速开始

需要 Node.js 20+：

```bash
npm install
npm run dev
```

浏览器打开 `http://127.0.0.1:5173` 即可使用。

构建生产产物并启动本地轻量服务：

```bash
npm run build
npm start
# 默认监听 http://127.0.0.1:4173
```

## 在 WorkBuddy 中启动与反代接入

### 方式一：自动检测本机 WorkBuddy 反代（推荐）
1. 启动你的 WorkBuddy 反代服务（如 `proxy-hub` / `workbuddy2api`，默认监听 `http://127.0.0.1:8787/v1`）。
2. 在 WorkBuddy 中运行 `npm run dev` 或 `npm start`。
3. 打开工作台右上角「配置 API Key」，工作台会自动提示检测到本地反代，点击 **「一键接入」** 并拉取可用模型即可使用。

### 方式二：通过环境变量注入 WorkBuddy Token
在 WorkBuddy 启动命令中直接传入环境变量，前端无需再手动填密钥（Token 只停留在本地 Node 进程，不暴露到浏览器）：

```bash
WORKBUDDY_PROXY_URL=http://127.0.0.1:8787/v1 \
WORKBUDDY_TOKEN=your_workbuddy_token \
WORKBUDDY_MODEL=deepseek-chat \
npm start
```

同样兼容标准 `OPENAI_BASE_URL`、`OPENAI_API_KEY`、`OPENAI_MODEL` 环境变量。

## 静态部署（GitHub Pages / Cloudflare Pages / Vercel）

构建命令：`npm run build`，输出目录：`dist`。  
纯静态部署时，工作台会自动切换为浏览器直连模式，用户填入支持 CORS 的 OpenAI 兼容 API（如 DeepSeek、OpenRouter、自建反代等）即可直接使用。
