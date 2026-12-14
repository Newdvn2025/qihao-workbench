export type ProviderPresetId =
  | 'workbuddy'
  | 'deepseek'
  | 'qwen'
  | 'openai'
  | 'openrouter'
  | 'custom'

export interface ApiConfig {
  preset: ProviderPresetId
  baseUrl: string
  apiKey: string
  model: string
  useLocalProxy: boolean
  useServerToken: boolean
}

export interface WorkBuddyStatus {
  proxyAvailable: boolean
  hasServerToken: boolean
  detectedBaseUrl: string
  detectedModel: string
  detectedModels: string[]
  detectedSource: '' | 'env' | 'local-port'
}

export type ContentFormat = '图文笔记' | '口播脚本' | '实拍视频'

export interface DirectionSuggestion {
  id: string
  niche: string
  audience: string
  angle: string
  why: string
  sampleTopic: string
}

export interface DirectionProfile {
  rawIdea: string
  niche: string
  audience: string
  angle: string
  tone: string
  suggestions: DirectionSuggestion[]
}

export interface TopicItem {
  id: string
  title: string
  angle: string
  hook: string
  reason: string
  format: ContentFormat
  status: 'idea' | 'drafted' | 'published'
  createdAt: number
}

export interface DraftItem {
  topicId: string
  format: ContentFormat
  titles: string[]
  activeTitle: string
  hook: string
  body: string
  cta: string
  tags: string[]
  updatedAt: number
}

export interface WorkspaceState {
  version: 2
  direction: DirectionProfile
  candidateTopics: TopicItem[]
  savedTopics: TopicItem[]
  drafts: Record<string, DraftItem>
}

export type StepId = 'direction' | 'topics' | 'writer'
