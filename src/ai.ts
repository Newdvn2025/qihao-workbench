import { uid } from './storage'
import type {
  ApiConfig,
  ContentFormat,
  DirectionProfile,
  DirectionSuggestion,
  DraftItem,
  ProviderPresetId,
  TopicItem,
  WorkBuddyStatus,
} from './types'

export interface ProviderPreset {
  id: ProviderPresetId
  label: string
  baseUrl: string
  defaultModel: string
  hint: string
  keyPlaceholder: string
  keyOptional?: boolean
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'workbuddy',
    label: 'WorkBuddy / 本地反代',
    baseUrl: 'http://127.0.0.1:8787/v1',
    defaultModel: 'deepseek-chat',
    hint: '通过 WorkBuddy 启动或运行本地反代（如 proxy-hub / workbuddy2api）时直接复用本地 Token。',
    keyPlaceholder: 'WorkBuddy 反代 Token（未设鉴权或用环境变量可留空）',
    keyOptional: true,
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    hint: '性价比极高，中文自媒体文案表现稳健。',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'qwen',
    label: '阿里云百炼 (Qwen)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    hint: '阿里云 DashScope OpenAI 兼容接口。',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    hint: '官方 OpenAI 接口或兼容中转。',
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    hint: '聚合多家大模型，浏览器直连友好。',
    keyPlaceholder: 'sk-or-v1-...',
  },
  {
    id: 'custom',
    label: '自定义兼容接口',
    baseUrl: '',
    defaultModel: '',
    hint: '支持任意 OpenAI Chat Completions 兼容端点（如 Ollama、One API、New API）。',
    keyPlaceholder: '你的 API Key（本地模型可留空）',
    keyOptional: true,
  },
]

export async function detectWorkBuddyStatus(): Promise<WorkBuddyStatus> {
  try {
    const resp = await fetch('/api/workbuddy-status', {
      signal: AbortSignal.timeout(2500),
    })
    if (!resp.ok) throw new Error('no local server')
    return (await resp.json()) as WorkBuddyStatus
  } catch {
    return {
      proxyAvailable: false,
      hasServerToken: false,
      detectedBaseUrl: '',
      detectedModel: '',
      detectedModels: [],
      detectedSource: '',
    }
  }
}

function normalizeUrl(url: string): string {
  return url
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/models\/?$/i, '')
    .replace(/\/+$/, '')
}

export async function fetchAvailableModels(
  config: ApiConfig,
  proxyAvailable: boolean
): Promise<string[]> {
  const baseUrl = normalizeUrl(config.baseUrl)
  if (!baseUrl) throw new Error('请先填写 API Base URL')

  if (proxyAvailable && config.useLocalProxy) {
    const resp = await fetch('/api/proxy/models', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        baseUrl,
        apiKey: config.apiKey,
        useServerToken: config.useServerToken,
      }),
    })
    const data = await resp.json().catch(() => ({}))
    if (!resp.ok) {
      throw new Error(data.error || `拉取模型列表失败（HTTP ${resp.status}）`)
    }
    return Array.isArray(data.models) ? data.models : []
  }

  const headers: Record<string, string> = { accept: 'application/json' }
  if (config.apiKey.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`
  const resp = await fetch(`${baseUrl}/models`, { headers })
  if (!resp.ok) {
    throw new Error(`拉取模型列表失败（HTTP ${resp.status}）`)
  }
  const data = await resp.json()
  return Array.isArray(data?.data)
    ? data.data.map((m: { id?: string }) => m?.id).filter(Boolean)
    : []
}

async function chatCompletion(
  config: ApiConfig,
  proxyAvailable: boolean,
  messages: { role: 'system' | 'user'; content: string }[],
  temperature = 0.75,
  signal?: AbortSignal
): Promise<string> {
  const baseUrl = normalizeUrl(config.baseUrl)
  if (!baseUrl) {
    throw new Error('请先在右上角「API 设置」中配置 API Base URL 或接入 WorkBuddy 反代。')
  }
  if (!config.model.trim()) {
    throw new Error('请先在右上角「API 设置」中填写模型名称（Model）。')
  }
  const preset = PROVIDER_PRESETS.find((p) => p.id === config.preset)
  if (!preset?.keyOptional && !config.apiKey.trim() && !config.useServerToken) {
    throw new Error('请先在右上角「API 设置」中填写你的 API Key。')
  }

  const payload = {
    model: config.model.trim(),
    messages,
    temperature,
  }

  let resp: Response
  if (proxyAvailable && config.useLocalProxy) {
    resp = await fetch('/api/proxy/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        baseUrl,
        apiKey: config.apiKey.trim(),
        useServerToken: config.useServerToken,
        payload,
      }),
      signal,
    })
  } else {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    }
    if (config.apiKey.trim()) {
      headers.authorization = `Bearer ${config.apiKey.trim()}`
    }
    resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    })
  }

  const rawText = await resp.text()
  if (!resp.ok) {
    let detail = rawText.slice(0, 220)
    try {
      const parsed = JSON.parse(rawText)
      detail = parsed?.error?.message || parsed?.error || parsed?.message || detail
    } catch {
      // keep raw snippet
    }
    throw new Error(`模型调用失败（HTTP ${resp.status}）：${detail}`)
  }

  let json: {
    choices?: { message?: { content?: string } }[]
    error?: { message?: string } | string
  }
  try {
    json = JSON.parse(rawText)
  } catch {
    throw new Error('模型返回格式异常（非有效 JSON）')
  }

  const content = json?.choices?.[0]?.message?.content
  if (!content || typeof content !== 'string') {
    throw new Error('模型未返回有效文本内容，请检查模型名或重试。')
  }
  return content.trim()
}

export async function testConnection(
  config: ApiConfig,
  proxyAvailable: boolean
): Promise<string> {
  const reply = await chatCompletion(
    config,
    proxyAvailable,
    [
      { role: 'system', content: '你是连接测试助手。' },
      { role: 'user', content: '请只回复 OK' },
    ],
    0
  )
  return reply.slice(0, 40)
}

function extractJson<T>(raw: string): T {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    const objStart = cleaned.indexOf('{')
    const arrStart = cleaned.indexOf('[')
    const start =
      objStart === -1 ? arrStart : arrStart === -1 ? objStart : Math.min(objStart, arrStart)
    if (start >= 0) {
      const end = cleaned[start] === '[' ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}')
      if (end > start) {
        return JSON.parse(cleaned.slice(start, end + 1)) as T
      }
    }
    throw new Error('AI 返回的结构解析失败，请点击重试。')
  }
}

export async function suggestDirections(
  config: ApiConfig,
  proxyAvailable: boolean,
  rawIdea: string,
  signal?: AbortSignal
): Promise<DirectionSuggestion[]> {
  const text = await chatCompletion(
    config,
    proxyAvailable,
    [
      {
        role: 'system',
        content:
          '你是资深自媒体起号顾问，擅长帮普通人把零散经历变成清晰、能长期产出爆款选题的账号方向。请严格返回 JSON 数组，不要输出任何额外解释。',
      },
      {
        role: 'user',
        content: `用户的自我介绍或想法：\n${rawIdea}\n\n请提炼 3 个差异化、落地性强、适合长期更新的小红书/短视频起号方向。\n严格返回如下 JSON 数组格式：\n[\n  {\n    "niche": "简短赛道名（6-14字）",\n    "audience": "精准目标读者画像（10-25字）",\n    "angle": "一句话账号定位：帮谁解决什么具体问题（15-35字）",\n    "why": "为什么适合这个人做（20-45字）",\n    "sampleTopic": "这个方向最适合发的第一篇爆款选题标题"\n  }\n]`,
      },
    ],
    0.8,
    signal
  )

  const parsed = extractJson<Partial<DirectionSuggestion>[]>(text)
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('未能生成候选方向，请重试。')
  }
  return parsed.slice(0, 3).map((item) => ({
    id: uid(),
    niche: String(item.niche || '').trim(),
    audience: String(item.audience || '').trim(),
    angle: String(item.angle || '').trim(),
    why: String(item.why || '').trim(),
    sampleTopic: String(item.sampleTopic || '').trim(),
  }))
}

export async function generateTopics(
  config: ApiConfig,
  proxyAvailable: boolean,
  direction: DirectionProfile,
  angleFilter: string,
  extraKeyword: string,
  existingTitles: string[],
  signal?: AbortSignal
): Promise<TopicItem[]> {
  const avoidBlock =
    existingTitles.length > 0
      ? `\n避免与以下已有选题重复：\n- ${existingTitles.slice(0, 15).join('\n- ')}`
      : ''

  const text = await chatCompletion(
    config,
    proxyAvailable,
    [
      {
        role: 'system',
        content:
          '你是爆款自媒体选题策划师。你的选题必须具体、有情绪或实用价值、贴近真实场景，绝不输出空泛的大道理标题。请严格返回 JSON 数组，不要输出额外解释。',
      },
      {
        role: 'user',
        content: `账号方向信息：\n- 赛道：${direction.niche}\n- 目标读者：${direction.audience || '泛精准人群'}\n- 核心定位：${direction.angle || '实用分享'}\n- 表达风格：${direction.tone || '真诚接地气'}\n- 偏好切入角度：${angleFilter || '不限（覆盖痛点、实操、复盘、反常识等）'}\n- 补充主题/关键词：${extraKeyword || '无'}${avoidBlock}\n\n请生成 6 条高点击率、普通人容易写出来的优质选题。\n严格返回 JSON 数组：\n[\n  {\n    "title": "像真人在小红书/抖音会发的吸引人标题（12-26字）",\n    "angle": "切入类型标签（如：避坑指南 / 实操教程 / 真实复盘 / 反常识 / 工具效率）",\n    "hook": "开场第一句话怎么抓人（15-35字）",\n    "reason": "为什么读者会点进来和收藏（15-35字）",\n    "format": "图文笔记" | "口播脚本" | "实拍视频"\n  }\n]`,
      },
    ],
    0.85,
    signal
  )

  const parsed = extractJson<Partial<TopicItem>[]>(text)
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('未能生成候选选题，请重试。')
  }

  const validFormats: ContentFormat[] = ['图文笔记', '口播脚本', '实拍视频']
  const now = Date.now()
  return parsed.slice(0, 6).map((item) => ({
    id: uid(),
    title: String(item.title || '').trim(),
    angle: String(item.angle || '精选选题').trim(),
    hook: String(item.hook || '').trim(),
    reason: String(item.reason || '').trim(),
    format: validFormats.includes(item.format as ContentFormat)
      ? (item.format as ContentFormat)
      : '图文笔记',
    status: 'idea',
    createdAt: now,
  }))
}

export async function generateDraftContent(
  config: ApiConfig,
  proxyAvailable: boolean,
  direction: DirectionProfile,
  topic: TopicItem,
  format: ContentFormat,
  extraNote: string,
  signal?: AbortSignal
): Promise<DraftItem> {
  const formatGuide: Record<ContentFormat, string> = {
    图文笔记:
      '适合小红书图文：结构清晰、分点短句、有具体例子和可执行步骤，段落间留空行，读起来轻松不油腻。',
    口播脚本:
      '适合 60-90 秒短视频口播：短句化、口语化、像面对面跟朋友聊天，标注【停顿/重音】或【画面提示】即可，不要书面语。',
    实拍视频:
      '适合实拍 Vlog / 干货演示：按「镜头1 / 镜头2 / 镜头3...」分段，每段包含画面动作 + 对应字幕/旁白。',
  }

  const text = await chatCompletion(
    config,
    proxyAvailable,
    [
      {
        role: 'system',
        content:
          '你是擅长写自然、高互动自媒体内容的创作者。禁止 AI 味套话（如"在这个快节奏的时代""总而言之""家人们谁懂啊"过度堆砌）。请严格返回 JSON 对象，不要输出额外解释。',
      },
      {
        role: 'user',
        content: `账号背景：\n- 赛道：${direction.niche || '个人自媒体'}\n- 目标读者：${direction.audience || '对本主题感兴趣的人'}\n- 账号定位：${direction.angle || ''}\n- 风格要求：${direction.tone || '真诚接地气'}\n\n本次选题：\n- 标题：${topic.title}\n- 角度：${topic.angle}\n- 参考钩子：${topic.hook || '自动设计'}\n- 内容形式：${format}（${formatGuide[format]}）\n- 创作者补充要求：${extraNote || '无'}\n\n请生成可直接发布的内容草稿，严格返回 JSON 对象：\n{\n  "titles": ["备选爆款标题1", "备选爆款标题2", "备选爆款标题3"],\n  "hook": "黄金开头（1-3句，立刻留住读者）",\n  "body": "完整正文或分镜脚本（用换行分段，内容扎实可直接修改发布）",\n  "cta": "自然的评论区互动引导（1-2句）",\n  "tags": ["标签1", "标签2", "标签3", "标签4", "标签5"]\n}`,
      },
    ],
    0.78,
    signal
  )

  const parsed = extractJson<Partial<DraftItem>>(text)
  const titles = Array.isArray(parsed.titles) && parsed.titles.length > 0
    ? parsed.titles.map((t) => String(t).trim()).filter(Boolean)
    : [topic.title]

  return {
    topicId: topic.id,
    format,
    titles,
    activeTitle: titles[0] || topic.title,
    hook: String(parsed.hook || '').trim(),
    body: String(parsed.body || '').trim(),
    cta: String(parsed.cta || '').trim(),
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean)
      : [],
    updatedAt: Date.now(),
  }
}

export async function polishDraft(
  config: ApiConfig,
  proxyAvailable: boolean,
  draft: DraftItem,
  instruction: string,
  signal?: AbortSignal
): Promise<Partial<DraftItem>> {
  const text = await chatCompletion(
    config,
    proxyAvailable,
    [
      {
        role: 'system',
        content:
          '你是自媒体文案润色编辑。严格按要求改写，保持真实感和节奏，不要加多余寒暄。严格返回 JSON 对象。',
      },
      {
        role: 'user',
        content: `当前草稿（${draft.format}）：\n标题：${draft.activeTitle}\n开头：${draft.hook}\n正文：\n${draft.body}\n结尾：${draft.cta}\n\n改写要求：${instruction}\n\n严格返回 JSON 对象：\n{\n  "titles": ["新标题1", "新标题2", "新标题3"],\n  "hook": "改写后的开头",\n  "body": "改写后的正文",\n  "cta": "改写后的结尾"\n}`,
      },
    ],
    0.75,
    signal
  )

  const parsed = extractJson<Partial<DraftItem>>(text)
  const titles = Array.isArray(parsed.titles) && parsed.titles.length > 0
    ? parsed.titles.map((t) => String(t).trim()).filter(Boolean)
    : draft.titles

  return {
    titles,
    activeTitle: titles[0] || draft.activeTitle,
    hook: parsed.hook ? String(parsed.hook).trim() : draft.hook,
    body: parsed.body ? String(parsed.body).trim() : draft.body,
    cta: parsed.cta ? String(parsed.cta).trim() : draft.cta,
    updatedAt: Date.now(),
  }
}
