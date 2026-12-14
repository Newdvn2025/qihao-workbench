import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Compass,
  Download,
  Lightbulb,
  PenTool,
  Settings2,
  Sparkles,
  Upload,
} from 'lucide-react'
import {
  PROVIDER_PRESETS,
  detectWorkBuddyStatus,
  generateDraftContent,
  generateTopics,
  polishDraft,
  suggestDirections,
} from './ai'
import { SettingsModal } from './components/SettingsModal'
import { StepDirection } from './components/StepDirection'
import { StepTopics } from './components/StepTopics'
import { StepWriter } from './components/StepWriter'
import {
  loadApiConfig,
  loadWorkspace,
  saveApiConfig,
  saveWorkspace,
  uid,
} from './storage'
import type {
  ApiConfig,
  ContentFormat,
  DirectionProfile,
  DirectionSuggestion,
  DraftItem,
  StepId,
  TopicItem,
  WorkBuddyStatus,
  WorkspaceState,
} from './types'

const STEPS: { id: StepId; num: number; label: string; icon: typeof Compass }[] = [
  { id: 'direction', num: 1, label: '定方向', icon: Compass },
  { id: 'topics', num: 2, label: '找选题', icon: Lightbulb },
  { id: 'writer', num: 3, label: '写内容', icon: PenTool },
]

export function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadWorkspace())
  const [apiConfig, setApiConfig] = useState<ApiConfig>(() => loadApiConfig())
  const [workbuddy, setWorkbuddy] = useState<WorkBuddyStatus>({
    proxyAvailable: false,
    hasServerToken: false,
    detectedBaseUrl: '',
    detectedModel: '',
    detectedModels: [],
    detectedSource: '',
  })

  const [step, setStep] = useState<StepId>(() =>
    loadWorkspace().direction.niche.trim() ? 'topics' : 'direction'
  )
  const [activeTopicId, setActiveTopicId] = useState<string>(
    () => loadWorkspace().savedTopics[0]?.id || ''
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busyLabel, setBusyLabel] = useState('')
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const abortRef = useRef<AbortController | null>(null)
  const toastTimer = useRef<number | null>(null)
  const importInputRef = useRef<HTMLInputElement | null>(null)

  const notify = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2800)
  }, [])

  const updateWorkspace = useCallback((updater: (prev: WorkspaceState) => WorkspaceState) => {
    setWorkspace((prev) => {
      const next = updater(prev)
      saveWorkspace(next)
      return next
    })
  }, [])

  const refreshWorkBuddy = useCallback(async () => {
    const status = await detectWorkBuddyStatus()
    setWorkbuddy(status)
    setApiConfig((prev) => {
      // Auto-adopt WorkBuddy env/local proxy if user hasn't configured an explicit key yet
      if (
        prev.preset === 'workbuddy' &&
        !prev.apiKey &&
        status.detectedBaseUrl
      ) {
        const next: ApiConfig = {
          ...prev,
          baseUrl: status.detectedBaseUrl,
          model: status.detectedModel || prev.model,
          useLocalProxy: status.proxyAvailable,
          useServerToken: status.hasServerToken,
        }
        saveApiConfig(next)
        return next
      }
      return prev
    })
  }, [])

  useEffect(() => {
    void refreshWorkBuddy()
  }, [refreshWorkBuddy])

  const handleSaveApiConfig = (next: ApiConfig) => {
    setApiConfig(next)
    saveApiConfig(next)
    setError('')
    notify('API 配置已保存在本机')
  }

  const isApiReady = (() => {
    if (!apiConfig.baseUrl.trim() || !apiConfig.model.trim()) return false
    const preset = PROVIDER_PRESETS.find((p) => p.id === apiConfig.preset)
    if (preset?.keyOptional) return true
    return Boolean(apiConfig.apiKey.trim() || (workbuddy.hasServerToken && apiConfig.useServerToken))
  })()

  const ensureApiReady = (): boolean => {
    if (isApiReady) return true
    setSettingsOpen(true)
    notify('请先配置你的 API Key 或接入 WorkBuddy 本地反代')
    return false
  }

  const runAiTask = async (label: string, fn: (signal: AbortSignal) => Promise<void>) => {
    if (!ensureApiReady()) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setBusyLabel(label)
    setError('')
    try {
      await fn(controller.signal)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        notify('已取消生成')
      } else {
        setError(err instanceof Error ? err.message : 'AI 调用失败，请检查配置或重试')
      }
    } finally {
      setBusyLabel('')
      abortRef.current = null
    }
  }

  const handleDirectionChange = (patch: Partial<DirectionProfile>) => {
    updateWorkspace((prev) => ({
      ...prev,
      direction: { ...prev.direction, ...patch },
    }))
  }

  const handleSuggestDirections = async () => {
    await runAiTask('正在为你提炼 3 个账号方向...', async (signal) => {
      const suggestions = await suggestDirections(
        apiConfig,
        workbuddy.proxyAvailable,
        workspace.direction.rawIdea,
        signal
      )
      updateWorkspace((prev) => ({
        ...prev,
        direction: { ...prev.direction, suggestions },
      }))
      notify('已生成 3 个方向建议，点选即可采用')
    })
  }

  const handleAdoptSuggestion = (item: DirectionSuggestion) => {
    updateWorkspace((prev) => ({
      ...prev,
      direction: {
        ...prev.direction,
        niche: item.niche,
        audience: item.audience,
        angle: item.angle,
      },
    }))
    notify(`已采用方向「${item.niche}」`)
  }

  const handleGenerateTopics = async (angleFilter: string, keyword: string) => {
    await runAiTask('正在为你策划 6 条选题...', async (signal) => {
      const existing = [
        ...workspace.savedTopics.map((t) => t.title),
        ...workspace.candidateTopics.map((t) => t.title),
      ]
      const list = await generateTopics(
        apiConfig,
        workbuddy.proxyAvailable,
        workspace.direction,
        angleFilter,
        keyword,
        existing,
        signal
      )
      updateWorkspace((prev) => ({
        ...prev,
        candidateTopics: list,
      }))
      notify(`已生成 ${list.length} 条新选题`)
    })
  }

  const handleSaveTopic = (topic: TopicItem) => {
    updateWorkspace((prev) => {
      if (prev.savedTopics.some((t) => t.id === topic.id)) return prev
      return {
        ...prev,
        savedTopics: [topic, ...prev.savedTopics],
      }
    })
    notify('已收藏到我的选题池')
  }

  const handleRemoveSaved = (id: string) => {
    updateWorkspace((prev) => {
      const nextSaved = prev.savedTopics.filter((t) => t.id !== id)
      const nextDrafts = { ...prev.drafts }
      delete nextDrafts[id]
      return {
        ...prev,
        savedTopics: nextSaved,
        drafts: nextDrafts,
      }
    })
    if (activeTopicId === id) {
      setActiveTopicId('')
    }
    notify('已移除选题')
  }

  const handleAddManualTopic = (title: string, format: ContentFormat) => {
    const item: TopicItem = {
      id: uid(),
      title,
      angle: '自拟选题',
      hook: '',
      reason: '',
      format,
      status: 'idea',
      createdAt: Date.now(),
    }
    updateWorkspace((prev) => ({
      ...prev,
      savedTopics: [item, ...prev.savedTopics],
    }))
    notify('已添加到选题池')
  }

  const handleWriteTopic = (topic: TopicItem) => {
    updateWorkspace((prev) => {
      const exists = prev.savedTopics.some((t) => t.id === topic.id)
      return {
        ...prev,
        savedTopics: exists ? prev.savedTopics : [topic, ...prev.savedTopics],
      }
    })
    setActiveTopicId(topic.id)
    setStep('writer')
  }

  const currentTopicId = activeTopicId || workspace.savedTopics[0]?.id || ''
  const currentDraft = currentTopicId ? workspace.drafts[currentTopicId] || null : null

  const handleGenerateDraft = async (
    topic: TopicItem,
    format: ContentFormat,
    extraNote: string
  ) => {
    await runAiTask(`正在生成《${topic.title.slice(0, 14)}...》...`, async (signal) => {
      const draft = await generateDraftContent(
        apiConfig,
        workbuddy.proxyAvailable,
        workspace.direction,
        topic,
        format,
        extraNote,
        signal
      )
      updateWorkspace((prev) => ({
        ...prev,
        savedTopics: prev.savedTopics.map((t) =>
          t.id === topic.id && t.status === 'idea' ? { ...t, status: 'drafted' } : t
        ),
        drafts: {
          ...prev.drafts,
          [topic.id]: draft,
        },
      }))
      notify('内容草稿已生成，可直接修改或复制')
    })
  }

  const handlePolishDraft = async (instruction: string) => {
    if (!currentDraft || !currentTopicId) return
    await runAiTask('正在按要求润色草稿...', async (signal) => {
      const patched = await polishDraft(
        apiConfig,
        workbuddy.proxyAvailable,
        currentDraft,
        instruction,
        signal
      )
      updateWorkspace((prev) => ({
        ...prev,
        drafts: {
          ...prev.drafts,
          [currentTopicId]: {
            ...currentDraft,
            ...patched,
          },
        },
      }))
      notify('草稿已润色更新')
    })
  }

  const handleUpdateDraft = (patch: Partial<DraftItem>) => {
    if (!currentDraft || !currentTopicId) return
    updateWorkspace((prev) => ({
      ...prev,
      drafts: {
        ...prev.drafts,
        [currentTopicId]: {
          ...currentDraft,
          ...patch,
          updatedAt: Date.now(),
        },
      },
    }))
  }

  const handleTogglePublished = (topicId: string) => {
    updateWorkspace((prev) => ({
      ...prev,
      savedTopics: prev.savedTopics.map((t) =>
        t.id === topicId
          ? { ...t, status: t.status === 'published' ? 'drafted' : 'published' }
          : t
      ),
    }))
  }

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], {
      type: 'application/json;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `qihao-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    notify('已导出本机数据备份')
  }

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as Partial<WorkspaceState>
        if (!parsed || typeof parsed !== 'object' || !parsed.direction) {
          throw new Error('备份文件格式不正确')
        }
        const merged: WorkspaceState = {
          version: 2,
          direction: parsed.direction,
          candidateTopics: Array.isArray(parsed.candidateTopics) ? parsed.candidateTopics : [],
          savedTopics: Array.isArray(parsed.savedTopics) ? parsed.savedTopics : [],
          drafts: parsed.drafts && typeof parsed.drafts === 'object' ? parsed.drafts : {},
        }
        saveWorkspace(merged)
        setWorkspace(merged)
        notify('已恢复本地工作台数据')
      } catch {
        setError('导入失败：请选择有效的起号工作台 JSON 备份文件')
      }
    }
    reader.readAsText(file)
  }

  const stepDone: Record<StepId, boolean> = {
    direction: Boolean(workspace.direction.niche.trim()),
    topics: workspace.savedTopics.length > 0,
    writer: Object.keys(workspace.drafts).length > 0,
  }

  const currentProviderLabel =
    apiConfig.preset === 'workbuddy'
      ? workbuddy.detectedBaseUrl
        ? 'WorkBuddy 已接入'
        : 'WorkBuddy 反代'
      : apiConfig.model || '配置 API'

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <span className="brand-mark">
              <Sparkles size={16} />
            </span>
            <span>起号工作台</span>
            <span className="brand-tag">轻量开源版</span>
          </div>
        </div>

        <nav className="step-nav" aria-label="创作流程">
          {STEPS.map((s) => {
            const Icon = s.icon
            const active = step === s.id
            const done = stepDone[s.id]
            return (
              <button
                key={s.id}
                type="button"
                className={`step-pill ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                onClick={() => setStep(s.id)}
              >
                <span className="step-num">
                  {done && !active ? <Check size={12} /> : s.num}
                </span>
                <Icon size={15} className="step-icon" />
                <span>{s.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            className="icon-btn"
            title="导出本机数据备份"
            onClick={handleExportBackup}
          >
            <Download size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="导入备份 JSON"
            onClick={() => importInputRef.current?.click()}
          >
            <Upload size={16} />
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            hidden
            onChange={handleImportBackup}
          />
          <button
            type="button"
            className={`api-status-btn ${isApiReady ? 'ready' : 'pending'}`}
            onClick={() => setSettingsOpen(true)}
          >
            <span className="badge-dot" data-online={isApiReady} />
            <Settings2 size={14} />
            <span>{isApiReady ? currentProviderLabel : '配置 API Key'}</span>
          </button>
        </div>
      </header>

      <main className="main-area">
        {!isApiReady && (
          <div className="setup-banner">
            <div>
              <strong>无需注册登录，自带 API Key 或接入 WorkBuddy 反代即可开始</strong>
              <p className="muted-sm">
                所有选题与草稿只存在你的浏览器本地，密钥不上传第三方服务器。
              </p>
            </div>
            <button type="button" className="btn-primary btn-sm" onClick={() => setSettingsOpen(true)}>
              立即配置模型
            </button>
          </div>
        )}

        {error && (
          <div className="alert alert-err top-alert" role="alert">
            <span>{error}</span>
            <button type="button" className="btn-ghost btn-xs" onClick={() => setError('')}>
              关闭
            </button>
          </div>
        )}

        {step === 'direction' && (
          <StepDirection
            direction={workspace.direction}
            busy={Boolean(busyLabel)}
            onChange={handleDirectionChange}
            onSuggest={handleSuggestDirections}
            onAdoptSuggestion={handleAdoptSuggestion}
            onNext={() => setStep('topics')}
          />
        )}

        {step === 'topics' && (
          <StepTopics
            direction={workspace.direction}
            candidates={workspace.candidateTopics}
            savedTopics={workspace.savedTopics}
            busy={Boolean(busyLabel)}
            onGenerate={handleGenerateTopics}
            onSaveTopic={handleSaveTopic}
            onRemoveSaved={handleRemoveSaved}
            onAddManualTopic={handleAddManualTopic}
            onWriteTopic={handleWriteTopic}
            onEditDirection={() => setStep('direction')}
          />
        )}

        {step === 'writer' && (
          <StepWriter
            savedTopics={workspace.savedTopics}
            activeTopicId={currentTopicId}
            draft={currentDraft}
            busy={Boolean(busyLabel)}
            onSelectTopic={(id) => setActiveTopicId(id)}
            onGenerateDraft={handleGenerateDraft}
            onPolishDraft={handlePolishDraft}
            onUpdateDraft={handleUpdateDraft}
            onTogglePublished={handleTogglePublished}
            onGoTopics={() => setStep('topics')}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="app-footer">
        <span>数据仅保存在当前浏览器 · 纯前端 BYOK &amp; WorkBuddy 本地反代</span>
      </footer>

      {busyLabel && (
        <div className="busy-overlay" role="status" aria-live="polite">
          <div className="busy-card">
            <div className="spinner" />
            <div>
              <strong>{busyLabel}</strong>
              <p className="muted-sm">正在请求你配置的模型接口...</p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => abortRef.current?.abort()}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        config={apiConfig}
        workbuddy={workbuddy}
        onSave={handleSaveApiConfig}
        onClose={() => setSettingsOpen(false)}
        onRefreshWorkBuddy={refreshWorkBuddy}
      />
    </div>
  )
}
