# 起号工作台 · 网页版

工作台已部署到 Cloudflare Workers，正式入口为 [work.aigchong.cn](https://work.aigchong.cn/)。2026-11-13 已接入 React、TypeScript 和 Vite，并把公共布局、AI 等待界面、选题库、内容列表和视觉任务列表迁移到 React。构建和邮件配置见 [Cloudflare 部署说明](../deployment/CLOUDFLARE.md)。

## 起号与创作流程

1. 定赛道：先看页面绘制的操作流程，再开始站内 AI 访谈或复制提示词给常用 AI。站内访谈一次问一个问题，共九题，每题可展开 AI 回答指引，回看清单支持跳转修改。两条线的结果汇入同一份可删除条目的候选清单。勾选想比较的方向，查看多维评估后可补充自己的想法并更新报告，再选最多三个加入候选池。AI 为每个入池方向分别生成赛道、小红书搜索词和能力建议，也可联网找有公开链接的小红书原文或明确标注的站外案例。
2. 写定位与主页简介：多选带过来的赛道和关键词，存入当前计划的方向库。可在同一个输入框补充写法需求或粘贴参考文案，由 AI 按身份标签、内容价值和关注收获生成三套昵称、定位和简介，采用一套后可继续编辑。
3. 头像与主页封面：上传现有图片，在本机预览圆形头像与封面。可先去批量创作，稍后补图。
4. 批量生成选题：在弹窗勾选方向或补充主题，每次生成 5 条候选。挑选后加入选题库，再逐条创作。保存正文后自动进入内容创作，可以标记发布状态或送去视觉输出。

四个起号主环节置于页顶。环节内步骤可直接切换。AI 生成稿件后打开编辑页，确认文章后将标题、开场和正文带入「文章转图文」。助手按篇写作，视觉任务里确认逐页排版、上传参考图并输出图片。

新版继续读取原来的本机计划、选题、草稿和视觉历史。选题和内容列表支持标题搜索、状态筛选，以及行内编辑和制作图文。回收和发布状态放在每行「更多」里。视觉输出沿用同一表格，按任务显示类型、时间、状态和操作。

## 源码与本机预览

`workbench/` 维护网页源码。`scripts/build_workbench.py` 将其构建到 `dist/tools/qihao/`，并从原小程序生成共用的数据和 AI 提示词模块。网页专用的 `edge-functions/api/qihao/generate.js` 、`web-directions.js` 和 `web-note.js` 由人工维护。

复用源为 `/Users/hong/Projects/007-开发项目/01-小程序项目/起号导师/miniprogram/`。

在项目根目录运行。Node.js 要求 20.19+ 或 22.12+。

```sh
npm ci --prefix workbench
npm run --prefix workbench check
python3 scripts/build_workbench.py --workbench-only
node --test tests/qihao.test.mjs
node --env-file-if-exists=.env scripts/preview_workbench.mjs
```

PC 预览入口为 `http://127.0.0.1:8787/tools/qihao/`。预览服务器仅监听本机。窄屏布局预览为 `http://127.0.0.1:8787/__preview/qihao-mobile?width=390`。`--workbench-only` 只更新工作台产物及共用 API 模块。

### 界面维护

`ui/workbench.tsx` 负责导航、页面标题、保存提醒和生成状态。`ui/library.tsx` 负责可搜索的工作列表、状态和行操作。`ui/visual-tasks.tsx` 负责视觉任务列表。`ui/workbench.css` 集中管理底色、文字、边框、间距和断点。新增页面复用这些组件与样式。布局参考 Anthropic 的 [Frontend Design 技能](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md)。

`app.js` 仍负责赛道访谈、定位、主页设计、出题、草稿编辑、图文任务和原有数据逻辑。页面级组件按流程逐个迁移，共用现有存储格式。对于批量生成，用户可在等待层取消，已有文字或先前返回的结果继续保留。

## 登录、部署和支付方案

邮箱注册和登录使用验证码和 Turnstile。Google 与 GitHub 的授权回调由 Worker 处理，按 Supabase 提供商配置逐项开放。发件用 `mail.aigchong.cn` 的 Resend SMTP，客服 `support@aigchong.cn` 使用 Cloudflare Email Routing。开通步骤见 [Cloudflare 部署说明](../deployment/CLOUDFLARE.md#登录与邮件)。

| 范围 | 初步选型 |
| --- | --- |
| 部署 | [Cloudflare Workers + Static Assets](https://developers.cloudflare.com/workers/static-assets/) 部署工作台和同源 API。可用独立子域名做预览，验证大陆网络可达性后再切换公开入口。 |
| 登录 | [Supabase Auth 邮箱验证码](https://supabase.com/docs/guides/auth/auth-email-passwordless) + [Resend SMTP](https://resend.com/docs/send-with-supabase-smtp)。发件使用验证过的域名，内测覆盖 QQ、163、企业邮箱。[Cloudflare Email Sending](https://developers.cloudflare.com/email-service/) 也有 SMTP，当前给任意收件人发信需要 Workers 付费计划，发信功能处于测试阶段。 |
| 数据 | [D1](https://developers.cloudflare.com/d1/) 保存用户归属、计划、订单和生成任务，[R2](https://developers.cloudflare.com/r2/) 保存用户私有图片。登录后由用户确认是否导入本机数据，保留各条目的本机标识用于去重。 |
| 生图 | 在 Worker 验证用户后创建任务，按账号和任务类型管控频率、并发和用量。执行放在 [Queues](https://developers.cloudflare.com/queues/) 或 Workflows，按任务 ID 去重。 |
| 支付 | 优先核实 Creem 的大陆个人入驻、本人支付宝结算、买家支付宝可用区域和币种，以及头像、生图产品审核。Paddle 可作备选，须单独核实[人像业务审核](https://www.paddle.com/help/start/account-verification/what-am-i-not-allowed-to-sell-on-paddle)和[买家支付宝审批](https://developer.paddle.com/concepts/payment-methods/alipay/)。 |

模型接口已经校验登录。接入云存储和公开收费前，还需按用户做资源归属校验与用量控制。同源检查只能防止部分浏览器跨站请求。会话由 Worker 管理，使用 HttpOnly、Secure、SameSite Cookie，写操作校验来源并防 CSRF。邮箱验证码发送及验证均限流。密钥只保存在 Worker secrets。照片按用户隔离，下载须验证归属，签发短时链接。日志按任务和订单 ID 排查，省略上传照片、正文及验证码。

支付页由平台托管。Worker 从自己的商品配置创建订单，收到回调后验原始请求签名，核对订单、商品、金额和币种，按平台事件 ID 幂等处理开通、续费、退款和拒付。应用权限由服务端决定。使用 Creem 时，按其审核要求接 Moderation API 和 Customer Credits，D1 记录应用权限、订单与本地任务，不重复扣同一笔生成费用。 [Creem 审核要求](https://docs.creem.io/merchant-of-record/account-reviews/account-reviews) · [Creem Webhook](https://docs.creem.io/code/webhooks)

Creem 官方结算页列出中国个人账号可通过支付宝收款，2.0 公告列出买家侧支付宝，两端分别核实。Stripe 的普通 Payments 入驻地区包括香港，未列中国大陆。香港个人开户要求香港身份证。Stripe Atlas 会成立美国公司，后续有公司维护和税务申报。 [Creem 结算](https://docs.creem.io/merchant-of-record/finance/payouts#china) · [Creem 买家支付](https://www.creem.io/blog/introducing-creem-2-0) · [Stripe 地区](https://stripe.com/global) · [Stripe 香港开户](https://support.stripe.com/questions/requirements-for-hong-kong-based-businesses) · [Stripe Atlas](https://docs.stripe.com/atlas)

## 配置邮箱登录

在 Supabase 开启 Email 登录及注册，在 Confirm sign up 和 Magic Link 两个[邮件模板](https://supabase.com/dashboard/project/rhvsjchfgiwslsvqcopz/auth/templates)中使用 `<p>你的起号工作台验证码是 <strong>{{ .Token }}</strong>，请返回工作台输入。</p>`。移除模板中的 `{{ .ConfirmationURL }}`，保存两封模板后重新从正式站申请验证码，核对新邮件中的数字可以换取会话。

在 [Resend Domains](https://resend.com/domains) 添加并验证发件子域名 `mail.aigchong.cn`。发件所需的 DKIM 和返回路径 MX、SPF 已在 Cloudflare 公网 DNS 可见。Resend 验证通过后，可从 [Resend Integrations](https://resend.com/settings/integrations) 连接 `jhxhs`，或在该项目的 [SMTP 设置](https://supabase.com/dashboard/project/rhvsjchfgiwslsvqcopz/auth/smtp) 填写 `noreply@mail.aigchong.cn`、`smtp.resend.com`、端口 `465` 和用户名 `resend`。将发送权限的 Resend API Key 作为 SMTP 密码填入 Supabase。 [Resend SMTP 接入说明](https://resend.com/docs/send-with-supabase-smtp)

在本地项目的 `.env` 或 Worker 服务端环境中配置：

```dotenv
QIHAO_SUPABASE_URL=https://your-project.supabase.co
QIHAO_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
```

修改本地环境后重启预览服务。使用邮箱接收验证码，登录后刷新页面检查会话，再测试退出。配置后生成接口和真实对标接口要求有效会话。仅当使用本机预览服务且没有配置 Supabase 时，可以免登录调用本机模型。已有计划、草稿和视觉历史仍存当前浏览器。

## 接入用户已有 AI 服务

当前 PC 版使用阿里云百炼的 `qwen3.8-flash`，通过兼容 Chat Completions 的文本接口调用。

在预览或托管服务的服务端环境变量中配置：

| 变量 | 内容 |
| --- | --- |
| `QIHAO_AI_BASE_URL` | 提供方 Base URL，包含协议与版本前缀，末尾不加 `/chat/completions` |
| `QIHAO_AI_KEY` | 服务端 API Key |
| `QIHAO_AI_MODEL` | 提供方实际可用的模型 ID |

本地可将这些变量置于被 Git 忽略的 `.env`，以 `node --env-file=.env scripts/preview_workbench.mjs` 启动。密钥不进入静态文件、备份文件或浏览器。服务端仅接受指定任务，不允许访问者传入模型地址、系统提示词或密钥。请求有同源检查、资料大小上限、超时和生成结构校验；没有启用跨站 CORS。

免费开放是访问者无需付费，模型调用仍由网站运营者承担。正式公开前，依据实际服务额度在托管平台配置请求频率与总预算限制；应用中的同源检查不是防滥用或计费上限机制。

## 小红书对标搜索

「对标库」里的「搜小红书对标 · Pro」支持「对标文章」和「对标用户」。可以用当前赛道关键词搜公开笔记，也可以按账号昵称或小红书号直接搜用户。正文和主页优先通过结果中的小红书链接打开。没有链接的结果可在站内查看已有摘要。收藏用户时填写账号昵称和主页简介原文。账号和选中的笔记分别保存到左侧「对标库」的用户和文章页。

本机可在服务端配置 `QIHAO_BENCHMARK_MODE=demo`，使用模拟数据体验搜索、详情和收藏，演示模式不向 SocialDataX 发请求。接入真实数据时使用 `QIHAO_BENCHMARK_MODE=live` 并配置 `SOCIALDATAX_API_KEY`。SocialDataX 和千问使用各自的凭据。接口、字段和计费以 [SocialDataX 小红书 API 文档](https://socialdatax.com/api-docs/xhs/) 为准。

## 上线状态

当前版本用于本机预览。官网当前打包脚本面向单页首页，后续公开工作台时需要单独处理工作台静态路由、服务端接口和生产环境变量。

## 视觉输出

从侧栏进入，上传或粘贴一张参考图，选择头像、字体与文字、IP / Q 版角色、插画与手绘或品牌视觉。主动开始分析后，图片会发送给百炼。页面输出可复用的提示词和视觉拆解，任务和结果保存在当前浏览器。视觉模型默认使用 `qwen3.8-flash`，可通过服务端变量 `QIHAO_VISION_MODEL` 指定同端点可用的其他视觉模型。

「参考图生图」可选择模仿照片风格或沿用参考排版。自媒体封面预设会带入画幅及对应的提示词。生图默认使用 `qwen-image-3.0-pro`，可通过 `QIHAO_IMAGE_MODEL` 设置。每批最多 6 张，界面最多请求 9 张，已返回的图片会在后续批次失败时保留。生成图链接有时效，请打开原图保存。

「文章转图文」使用已配置的文字模型把文章拆成 1–9 页，每页标题、正文和版式可编辑。确认逐页方案后上传一张排版参考图，先用 `qwen-image-3.0-pro` 出一张整套宫格，输入反馈后可重出预览或按页生成 3:4 成品。逐页任务失败后可继续生成缺失的页。

「视觉输出」先显示图文创作任务列表，从「新建任务」选择功能。任务草稿与生成记录保存在当前浏览器的 IndexedDB 中，包括反推提示词、参考图生图、图文宫格和成品。图片能下载到本机缓存时会保留原图，下载失败时保留原始链接。清除站点数据会删除记录。

第三步「从照片制作个人 IP」借鉴 [Punk IP Illustrations](https://github.com/adrianpunk/punk-ip-illustrations) 的辨识特征、角色确认与复用流程。首版支持像素、毛毡、潦草、皮克斯、我的世界和 Grok Bot 六种风格。采用头像后用同一角色生成封面，两个结果可以分别采用到主页。

主页封面先用已确认的头像与 Style DNA 整理三种设计方向，再生成一张三方案对照图。采用某套方案时，将对应的 4:3 区域裁成 1200 × 900 并更新主页预览。
