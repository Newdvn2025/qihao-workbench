import type { ApiConfig, WorkspaceState } from './types'

const WORKSPACE_KEY = 'qihao_workbench_v2'
const API_CONFIG_KEY = 'qihao_api_config_v2'

export const DEFAULT_API_CONFIG: ApiConfig = {
  preset: 'workbuddy',
  baseUrl: 'http://127.0.0.1:8787/v1',
  apiKey: '',
  model: 'deepseek-chat',
  useLocalProxy: true,
  useServerToken: false,
}

export const EMPTY_WORKSPACE: WorkspaceState = {
  version: 2,
  direction: {
    rawIdea: '',
    niche: '',
    audience: '',
    angle: '',
    tone: '真诚接地气、有具体细节、少套话',
    suggestions: [],
  },
  candidateTopics: [],
  savedTopics: [],
  drafts: {},
}

export function loadApiConfig(): ApiConfig {
  try {
    const raw = localStorage.getItem(API_CONFIG_KEY)
    if (!raw) return { ...DEFAULT_API_CONFIG }
    const parsed = JSON.parse(raw) as Partial<ApiConfig>
    return {
      ...DEFAULT_API_CONFIG,
      ...parsed,
    }
  } catch {
    return { ...DEFAULT_API_CONFIG }
  }
}

export function saveApiConfig(config: ApiConfig): void {
  localStorage.setItem(API_CONFIG_KEY, JSON.stringify(config))
}

export function loadWorkspace(): WorkspaceState {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY)
    if (!raw) return structuredClone(EMPTY_WORKSPACE)
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>
    return {
      version: 2,
      direction: {
        ...EMPTY_WORKSPACE.direction,
        ...(parsed.direction || {}),
        suggestions: Array.isArray(parsed.direction?.suggestions)
          ? parsed.direction.suggestions
          : [],
      },
      candidateTopics: Array.isArray(parsed.candidateTopics) ? parsed.candidateTopics : [],
      savedTopics: Array.isArray(parsed.savedTopics) ? parsed.savedTopics : [],
      drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
    }
  } catch {
    return structuredClone(EMPTY_WORKSPACE)
  }
}

export function saveWorkspace(state: WorkspaceState): void {
  localStorage.setItem(WORKSPACE_KEY, JSON.stringify(state))
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 10)
  }
  return Math.random().toString(36).slice(2, 12)
}
