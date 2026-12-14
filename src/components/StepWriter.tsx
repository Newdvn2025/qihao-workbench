import { useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileText,
  Sparkles,
  Wand2,
} from 'lucide-react'
import type { ContentFormat, DraftItem, TopicItem } from '../types'

interface Props {
  savedTopics: TopicItem[]
  activeTopicId: string
  draft: DraftItem | null
  busy: boolean
  onSelectTopic: (topicId: string) => void
  onGenerateDraft: (topic: TopicItem, format: ContentFormat, extraNote: string) => Promise<void>
  onPolishDraft: (instruction: string) => Promise<void>
  onUpdateDraft: (patch: Partial<DraftItem>) => void
  onTogglePublished: (topicId: string) => void
  onGoTopics: () => void
  onNotify: (msg: string) => void
}

const FORMATS: ContentFormat[] = ['图文笔记', '口播脚本', '实拍视频']

const POLISH_ACTIONS = [
  { label: '更口语自然', prompt: '改得更像真人在聊天，去掉书面语和模板感，短句化。' },
  { label: '更有干货细节', prompt: '补充更具体的操作步骤、场景例子或避坑细节，提高收藏价值。' },
  { label: '精简更紧凑', prompt: '删掉废话和铺垫，把整体篇幅压缩约 30%，节奏更干脆。' },
  { label: '换 3 个爆款标题', prompt: '正文基本保持不变，重点重新打磨 3 个点击率更高的差异化标题。' },
]

export function StepWriter({
  savedTopics,
  activeTopicId,
  draft,
  busy,
  onSelectTopic,
  onGenerateDraft,
  onPolishDraft,
  onUpdateDraft,
  onTogglePublished,
  onGoTopics,
  onNotify,
}: Props) {
  const activeTopic = savedTopics.find((t) => t.id === activeTopicId) || savedTopics[0] || null
  const [format, setFormat] = useState<ContentFormat>(
    draft?.format || activeTopic?.format || '图文笔记'
  )
  const [extraNote, setExtraNote] = useState('')
  const [copied, setCopied] = useState(false)

  const buildFullText = (d: DraftItem) => {
    const parts = [
      d.activeTitle,
      '',
      d.hook,
      '',
      d.body,
      '',
      d.cta,
      '',
      d.tags.map((t) => `#${t.replace(/^#/, '')}`).join(' '),
    ]
    return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  }

  const handleCopy = async () => {
    if (!draft) return
    try {
      await navigator.clipboard.writeText(buildFullText(draft))
      setCopied(true)
      onNotify('已复制成稿全文到剪贴板')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      onNotify('复制失败，请手动选中复制')
    }
  }

  const handleExportMd = () => {
    if (!draft) return
    const md = `# ${draft.activeTitle}\n\n> 形式：${draft.format}\n\n${draft.hook}\n\n${draft.body}\n\n${draft.cta}\n\n${draft.tags.map((t) => `#${t.replace(/^#/, '')}`).join(' ')}\n`
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(draft.activeTitle || '内容草稿').slice(0, 30)}.md`
    a.click()
    URL.revokeObjectURL(url)
    onNotify('已导出 Markdown 文件')
  }

  if (!activeTopic) {
    return (
      <div className="step-container">
        <div className="step-header">
          <div>
            <span className="step-kicker">第 3 步 · 写内容</span>
            <h1>一键生成可直接发布的内容</h1>
          </div>
        </div>
        <section className="card empty-card">
          <FileText size={32} className="accent-icon" />
          <h3>先挑一条想写的选题</h3>
          <p className="muted">
            你的选题池里还没有选题。回到第 2 步生成或添加一条选题，就能直接开始成稿。
          </p>
          <button type="button" className="btn-primary" onClick={onGoTopics}>
            去第 2 步挑选题
          </button>
        </section>
      </div>
    )
  }

  const isPublished = activeTopic.status === 'published'

  return (
    <div className="step-container">
      <div className="step-header">
        <div>
          <span className="step-kicker">第 3 步 · 写内容</span>
          <h1>生成并打磨你的发布成稿</h1>
        </div>
      </div>

      <section className="card">
        <div className="writer-top-grid">
          <div className="field-block">
            <label className="field-label" htmlFor="writer-topic-select">
              当前创作选题
            </label>
            <select
              id="writer-topic-select"
              value={activeTopic.id}
              onChange={(e) => {
                const next = savedTopics.find((t) => t.id === e.target.value)
                onSelectTopic(e.target.value)
                if (next) setFormat(next.format)
              }}
            >
              {savedTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.status === 'published' ? '已发' : t.status === 'drafted' ? '有稿' : '待写'}]{' '}
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          <div className="field-block">
            <label className="field-label">输出形式</label>
            <div className="chip-row">
              {FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`preset-pill ${format === f ? 'active' : ''}`}
                  disabled={busy}
                  onClick={() => setFormat(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="inline-bar">
          <input
            type="text"
            placeholder="可选：补充你的真实经历、数据、想提到的产品或案例..."
            value={extraNote}
            disabled={busy}
            onChange={(e) => setExtraNote(e.target.value)}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={() => void onGenerateDraft(activeTopic, format, extraNote)}
          >
            <Sparkles size={15} />
            {busy ? 'AI 正在写作...' : draft ? '重新生成内容' : '一键生成内容'}
          </button>
        </div>
      </section>

      {draft ? (
        <section className="card editor-card">
          <div className="editor-toolbar">
            <div className="polish-group">
              <span className="muted-sm polish-label">
                <Wand2 size={14} /> 快速润色：
              </span>
              {POLISH_ACTIONS.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  className="mini-chip"
                  disabled={busy}
                  onClick={() => void onPolishDraft(act.prompt)}
                >
                  {act.label}
                </button>
              ))}
            </div>

            <div className="export-group">
              <button
                type="button"
                className={isPublished ? 'btn-secondary btn-sm' : 'btn-ghost btn-sm'}
                onClick={() => onTogglePublished(activeTopic.id)}
              >
                <Check size={14} /> {isPublished ? '已发布' : '标记已发布'}
              </button>
              <button type="button" className="btn-secondary btn-sm" onClick={handleExportMd}>
                <Download size={14} /> 导出 MD
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={() => void handleCopy()}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? '已复制' : '复制全文'}
              </button>
            </div>
          </div>

          {draft.titles.length > 1 && (
            <div className="field-block">
              <label className="field-label">备选标题（点击切换）</label>
              <div className="title-choices">
                {draft.titles.map((t, i) => (
                  <button
                    key={i}
                    type="button"
                    className={`title-choice ${draft.activeTitle === t ? 'active' : ''}`}
                    onClick={() => onUpdateDraft({ activeTitle: t })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="field-block">
            <label className="field-label" htmlFor="ed-title">
              最终标题
            </label>
            <input
              id="ed-title"
              type="text"
              value={draft.activeTitle}
              onChange={(e) => onUpdateDraft({ activeTitle: e.target.value })}
            />
          </div>

          <div className="field-block">
            <label className="field-label" htmlFor="ed-hook">
              黄金开头（前 3 秒 / 首屏钩子）
            </label>
            <textarea
              id="ed-hook"
              rows={2}
              value={draft.hook}
              onChange={(e) => onUpdateDraft({ hook: e.target.value })}
            />
          </div>

          <div className="field-block">
            <label className="field-label" htmlFor="ed-body">
              正文 / 分镜脚本
            </label>
            <textarea
              id="ed-body"
              rows={13}
              value={draft.body}
              onChange={(e) => onUpdateDraft({ body: e.target.value })}
            />
          </div>

          <div className="form-grid">
            <div className="field-block">
              <label className="field-label" htmlFor="ed-cta">
                互动结尾（CTA）
              </label>
              <input
                id="ed-cta"
                type="text"
                value={draft.cta}
                onChange={(e) => onUpdateDraft({ cta: e.target.value })}
              />
            </div>

            <div className="field-block">
              <label className="field-label" htmlFor="ed-tags">
                话题标签（空格分隔）
              </label>
              <input
                id="ed-tags"
                type="text"
                value={draft.tags.map((t) => `#${t}`).join(' ')}
                onChange={(e) =>
                  onUpdateDraft({
                    tags: e.target.value
                      .split(/\s+/)
                      .map((t) => t.replace(/^#/, '').trim())
                      .filter(Boolean),
                  })
                }
              />
            </div>
          </div>
        </section>
      ) : (
        <section className="card empty-card">
          <Sparkles size={28} className="accent-icon" />
          <h3>准备好写出这篇《{activeTopic.title}》了吗？</h3>
          <p className="muted">
            选择上面的输出形式，点击「一键生成内容」，AI 会直接给你 3 个标题、开头钩子、完整正文和标签。
          </p>
        </section>
      )}
    </div>
  )
}
