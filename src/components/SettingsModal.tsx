import { useEffect, useState } from 'react'
import { Check, Eye, EyeOff, Plug, RefreshCw, Sparkles, X } from 'lucide-react'
import {
  PROVIDER_PRESETS,
  fetchAvailableModels,
  testConnection,
} from '../ai'
import type { ApiConfig, ProviderPresetId, WorkBuddyStatus } from '../types'

interface Props {
  open: boolean
  config: ApiConfig
  workbuddy: WorkBuddyStatus
  onSave: (next: ApiConfig) => void
  onClose: () => void
  onRefreshWorkBuddy: () => Promise<void>
}

export function SettingsModal({
  open,
  config,
  workbuddy,
  onSave,
  onClose,
  onRefreshWorkBuddy,
}: Props) {
  const [draft, setDraft] = useState<ApiConfig>(config)
  const [showKey, setShowKey] = useState(false)
  const [models, setModels] = useState<string[]>(workbuddy.detectedModels || [])
  const [loadingModels, setLoadingModels] = useState(false)
  const [testing, setTesting] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    if (open) {
      setDraft(config)
      setStatusMsg(null)
      if (workbuddy.detectedModels.length > 0) {
        setModels(workbuddy.detectedModels)
      }
    }
  }, [open, config, workbuddy.detectedModels])

  if (!open) return null

  const activePreset = PROVIDER_PRESETS.find((p) => p.id === draft.preset) || PROVIDER_PRESETS[0]

  const selectPreset = (presetId: ProviderPresetId) => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    setStatusMsg(null)
    if (presetId === 'workbuddy') {
      setDraft((prev) => ({
        ...prev,
        preset: 'workbuddy',
        baseUrl: workbuddy.detectedBaseUrl || preset.baseUrl,
        model: workbuddy.detectedModel || prev.model || preset.defaultModel,
        useLocalProxy: workbuddy.proxyAvailable,
        useServerToken: workbuddy.hasServerToken && !prev.apiKey,
      }))
      return
    }
    setDraft((prev) => ({
      ...prev,
      preset: presetId,
      baseUrl: preset.baseUrl || prev.baseUrl,
      model: preset.defaultModel || prev.model,
      useServerToken: false,
    }))
  }

  const applyDetectedWorkBuddy = () => {
    setDraft((prev) => ({
      ...prev,
      preset: 'workbuddy',
      baseUrl: workbuddy.detectedBaseUrl || 'http://127.0.0.1:8787/v1',
      model: workbuddy.detectedModel || prev.model || 'deepseek-chat',
      useLocalProxy: true,
      useServerToken: workbuddy.hasServerToken,
    }))
    if (workbuddy.detectedModels.length > 0) {
      setModels(workbuddy.detectedModels)
    }
    setStatusMsg({ type: 'ok', text: '已填入检测到的 WorkBuddy 本地反代配置，点击保存即可使用。' })
  }

  const handleFetchModels = async () => {
    setLoadingModels(true)
    setStatusMsg(null)
    try {
      const list = await fetchAvailableModels(draft, workbuddy.proxyAvailable)
      setModels(list)
      if (list.length > 0 && !draft.model) {
        setDraft((prev) => ({ ...prev, model: list[0] }))
      }
      setStatusMsg({
        type: 'ok',
        text: list.length > 0 ? `成功拉取 ${list.length} 个可用模型` : '接口连通，但未返回模型列表，请手动填写模型名。',
      })
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '拉取模型列表失败',
      })
    } finally {
      setLoadingModels(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setStatusMsg(null)
    try {
      const reply = await testConnection(draft, workbuddy.proxyAvailable)
      setStatusMsg({ type: 'ok', text: `连接成功！模型响应：${reply}` })
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '连接测试失败',
      })
    } finally {
      setTesting(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(draft)
    onClose()
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="settings-title">模型与 WorkBuddy 反代设置</h2>
            <p className="muted-sm">
              无需登录，不经过任何公共中转。密钥仅保存在当前浏览器本地。
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="workbuddy-banner">
          <div className="workbuddy-banner-head">
            <span className="badge-dot" data-online={Boolean(workbuddy.detectedBaseUrl)} />
            <strong>
              {workbuddy.detectedBaseUrl
                ? `已检测到 WorkBuddy / 本地反代（${workbuddy.detectedBaseUrl}）`
                : workbuddy.proxyAvailable
                  ? '本地反代转发已就绪（支持一键连接 WorkBuddy 本地反代）'
                  : '当前为纯静态部署模式（浏览器直连你的 API）'}
            </strong>
            <button
              type="button"
              className="btn-ghost btn-xs"
              onClick={() => void onRefreshWorkBuddy()}
            >
              <RefreshCw size={13} /> 重新检测
            </button>
          </div>
          {workbuddy.detectedBaseUrl ? (
            <div className="workbuddy-banner-actions">
              <span className="muted-sm">
                {workbuddy.hasServerToken
                  ? '已检测到环境变量 Token，可零配置直接使用。'
                  : '可直接复用本机 WorkBuddy 反代通道，自动解决浏览器跨域。'}
              </span>
              <button type="button" className="btn-primary btn-xs" onClick={applyDetectedWorkBuddy}>
                <Sparkles size={13} /> 一键接入
              </button>
            </div>
          ) : (
            <p className="muted-sm">
              在 WorkBuddy 中通过 <code>npm run dev</code> 或 <code>npm start</code> 启动本项目，并开启 WorkBuddy 本地反代（默认 <code>http://127.0.0.1:8787/v1</code>）或传入 <code>WORKBUDDY_PROXY_URL</code> / <code>WORKBUDDY_TOKEN</code> 环境变量即可免密直连。
            </p>
          )}
        </div>

        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="field-block">
            <label className="field-label">快捷服务商预设</label>
            <div className="preset-grid">
              {PROVIDER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-pill ${draft.preset === preset.id ? 'active' : ''}`}
                  onClick={() => selectPreset(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <p className="field-hint">{activePreset.hint}</p>
          </div>

          <div className="field-block">
            <label className="field-label" htmlFor="cfg-base-url">
              API Base URL（OpenAI 兼容地址，末尾不含 /chat/completions）
            </label>
            <input
              id="cfg-base-url"
              type="url"
              required
              placeholder="例如 http://127.0.0.1:8787/v1 或 https://api.deepseek.com/v1"
              value={draft.baseUrl}
              onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
            />
          </div>

          <div className="field-block">
            <div className="field-label-row">
              <label className="field-label" htmlFor="cfg-api-key">
                API Key / WorkBuddy Token
              </label>
              {workbuddy.hasServerToken && (
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={draft.useServerToken}
                    onChange={(e) => setDraft({ ...draft, useServerToken: e.target.checked })}
                  />
                  <span>使用启动环境变量 Token</span>
                </label>
              )}
            </div>
            <div className="input-with-action">
              <input
                id="cfg-api-key"
                type={showKey ? 'text' : 'password'}
                disabled={draft.useServerToken}
                placeholder={
                  draft.useServerToken
                    ? '已由启动环境变量 WORKBUDDY_TOKEN 自动注入'
                    : activePreset.keyPlaceholder
                }
                value={draft.useServerToken ? '' : draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? '隐藏密钥' : '显示密钥'}
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="field-block">
            <div className="field-label-row">
              <label className="field-label" htmlFor="cfg-model">
                模型名称（Model ID）
              </label>
              <button
                type="button"
                className="btn-ghost btn-xs"
                disabled={loadingModels}
                onClick={() => void handleFetchModels()}
              >
                <RefreshCw size={12} className={loadingModels ? 'spin' : ''} />
                {loadingModels ? '拉取中...' : '拉取可用模型'}
              </button>
            </div>
            <input
              id="cfg-model"
              type="text"
              required
              list="available-models-list"
              placeholder="例如 deepseek-chat / qwen-plus / gpt-4o-mini"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            />
            {models.length > 0 && (
              <datalist id="available-models-list">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            )}
            {models.length > 0 && (
              <div className="chip-row compact">
                {models.slice(0, 8).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`mini-chip ${draft.model === m ? 'active' : ''}`}
                    onClick={() => setDraft({ ...draft, model: m })}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {workbuddy.proxyAvailable && (
            <label className="inline-check proxy-toggle">
              <input
                type="checkbox"
                checked={draft.useLocalProxy}
                onChange={(e) => setDraft({ ...draft, useLocalProxy: e.target.checked })}
              />
              <span>通过本地反代服务（/api/proxy）转发请求，彻底避免浏览器 CORS 跨域限制</span>
            </label>
          )}

          {statusMsg && (
            <div className={`alert ${statusMsg.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
              {statusMsg.text}
            </div>
          )}

          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              disabled={testing}
              onClick={() => void handleTest()}
            >
              <Plug size={15} />
              {testing ? '测试中...' : '测试连接'}
            </button>
            <div className="footer-right">
              <button type="button" className="btn-ghost" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn-primary">
                <Check size={15} /> 保存配置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
