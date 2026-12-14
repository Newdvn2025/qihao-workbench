import { useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { ContentFormat, DirectionProfile, TopicItem } from '../types'

interface Props {
  direction: DirectionProfile
  candidates: TopicItem[]
  savedTopics: TopicItem[]
  busy: boolean
  onGenerate: (angleFilter: string, keyword: string) => Promise<void>
  onSaveTopic: (topic: TopicItem) => void
  onRemoveSaved: (id: string) => void
  onAddManualTopic: (title: string, format: ContentFormat) => void
  onWriteTopic: (topic: TopicItem) => void
  onEditDirection: () => void
}

const ANGLE_CHIPS = [
  '不限角度',
  '避坑指南',
  '实操教程',
  '真实复盘',
  '工具效率',
  '反常识观点',
  '新手入门',
]

export function StepTopics({
  direction,
  candidates,
  savedTopics,
  busy,
  onGenerate,
  onSaveTopic,
  onRemoveSaved,
  onAddManualTopic,
  onWriteTopic,
  onEditDirection,
}: Props) {
  const [angle, setAngle] = useState('不限角度')
  const [keyword, setKeyword] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'idea' | 'drafted' | 'published'>('all')
  const [manualTitle, setManualTitle] = useState('')
  const [manualFormat, setManualFormat] = useState<ContentFormat>('图文笔记')

  const savedIds = new Set(savedTopics.map((t) => t.id))

  const filteredSaved = savedTopics.filter((t) => {
    if (statusFilter !== 'all' && t.status !== statusFilter) return false
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      return (
        t.title.toLowerCase().includes(q) ||
        t.angle.toLowerCase().includes(q) ||
        t.hook.toLowerCase().includes(q)
      )
    }
    return true
  })

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualTitle.trim()) return
    onAddManualTopic(manualTitle.trim(), manualFormat)
    setManualTitle('')
  }

  return (
    <div className="step-container">
      <div className="step-header">
        <div>
          <span className="step-kicker">第 2 步 · 找选题</span>
          <h1>生成并挑选适合你的爆款选题</h1>
          <div className="direction-pill-bar">
            {direction.niche ? (
              <>
                <span className="tag-pill accent">当前赛道：{direction.niche}</span>
                {direction.audience && (
                  <span className="tag-pill">读者：{direction.audience}</span>
                )}
              </>
            ) : (
              <span className="tag-pill warn">尚未填写赛道方向，建议先完成第 1 步</span>
            )}
            <button type="button" className="btn-ghost btn-xs" onClick={onEditDirection}>
              修改方向
            </button>
          </div>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <Sparkles size={17} className="accent-icon" />
            <span>AI 选题生成器</span>
          </div>
        </div>

        <div className="field-block">
          <label className="field-label">选择切入角度</label>
          <div className="chip-row">
            {ANGLE_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                className={`preset-pill ${angle === chip ? 'active' : ''}`}
                disabled={busy}
                onClick={() => setAngle(chip)}
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-bar">
          <input
            type="text"
            placeholder="可选：补充想聊的具体关键词、热点或痛点（如：副业第一单、AI写周报）"
            value={keyword}
            disabled={busy}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && direction.niche.trim() && !busy) {
                void onGenerate(angle === '不限角度' ? '' : angle, keyword)
              }
            }}
          />
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !direction.niche.trim()}
            onClick={() => void onGenerate(angle === '不限角度' ? '' : angle, keyword)}
          >
            <Sparkles size={15} />
            {busy ? '正在生成选题...' : '生成 6 个选题'}
          </button>
        </div>

        {candidates.length > 0 && (
          <div className="topic-grid">
            {candidates.map((topic) => {
              const isSaved = savedIds.has(topic.id)
              return (
                <article key={topic.id} className="topic-card">
                  <div className="topic-meta">
                    <span className="tag-pill accent">{topic.angle}</span>
                    <span className="tag-pill">{topic.format}</span>
                  </div>
                  <h3>{topic.title}</h3>
                  {topic.hook && (
                    <p className="topic-detail">
                      <strong>开场钩子：</strong>
                      {topic.hook}
                    </p>
                  )}
                  {topic.reason && (
                    <p className="topic-detail muted-sm">
                      <strong>推荐理由：</strong>
                      {topic.reason}
                    </p>
                  )}
                  <div className="topic-actions">
                    <button
                      type="button"
                      className={isSaved ? 'btn-secondary btn-sm' : 'btn-ghost btn-sm'}
                      onClick={() => onSaveTopic(topic)}
                    >
                      {isSaved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                      {isSaved ? '已在选题池' : '收藏'}
                    </button>
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => onWriteTopic(topic)}
                    >
                      直接写这篇 <ArrowRight size={14} />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <Bookmark size={17} className="accent-icon" />
            <span>我的选题池（{savedTopics.length}）</span>
          </div>
          <div className="pool-controls">
            <div className="search-box">
              <Search size={14} />
              <input
                type="text"
                placeholder="搜索选题..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="filter-tabs">
              {(
                [
                  ['all', '全部'],
                  ['idea', '待写'],
                  ['drafted', '已写稿'],
                  ['published', '已发布'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`mini-chip ${statusFilter === id ? 'active' : ''}`}
                  onClick={() => setStatusFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <form className="manual-add-row" onSubmit={handleManualAdd}>
          <input
            type="text"
            placeholder="有自己的灵感？直接输入标题加入选题池..."
            value={manualTitle}
            onChange={(e) => setManualTitle(e.target.value)}
          />
          <select
            value={manualFormat}
            onChange={(e) => setManualFormat(e.target.value as ContentFormat)}
            aria-label="内容形式"
          >
            <option value="图文笔记">图文笔记</option>
            <option value="口播脚本">口播脚本</option>
            <option value="实拍视频">实拍视频</option>
          </select>
          <button type="submit" className="btn-secondary" disabled={!manualTitle.trim()}>
            <Plus size={15} /> 添加
          </button>
        </form>

        {filteredSaved.length === 0 ? (
          <div className="empty-state">
            {savedTopics.length === 0
              ? '选题池还是空的。点击上方「生成 6 个选题」或手动添加一条灵感吧。'
              : '没有匹配当前筛选条件的选题。'}
          </div>
        ) : (
          <div className="saved-list">
            {filteredSaved.map((topic) => (
              <div key={topic.id} className="saved-row">
                <div className="saved-main">
                  <div className="saved-badges">
                    <span
                      className={`status-badge ${topic.status}`}
                    >
                      {topic.status === 'published'
                        ? '已发布'
                        : topic.status === 'drafted'
                          ? '已写稿'
                          : '待写'}
                    </span>
                    <span className="tag-pill">{topic.format}</span>
                    {topic.angle && <span className="muted-sm">{topic.angle}</span>}
                  </div>
                  <div className="saved-title">{topic.title}</div>
                </div>
                <div className="saved-actions">
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => onWriteTopic(topic)}
                  >
                    <PenLine size={14} /> {topic.status === 'idea' ? '去写内容' : '编辑草稿'}
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="删除选题"
                    onClick={() => onRemoveSaved(topic.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
