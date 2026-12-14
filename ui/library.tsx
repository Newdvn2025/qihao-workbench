import { Archive, ArrowRight, Ellipsis, FileText, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'

type Topic = {
  id: string
  title: string
  format?: string
  hasDraft: boolean
  canVisualize: boolean
  published: boolean
}

export type LibraryData = {
  content: boolean
  items: Topic[]
  archived: { id: string; title: string }[]
  busy: boolean
}

function TopicAction({ action, id, disabled, children, primary = false }: {
  action: string
  id: string
  disabled: boolean
  children: ReactNode
  primary?: boolean
}) {
  return (
    <button type="button" className={primary ? 'ui-button ui-button-primary' : 'ui-button'} data-action={action} data-id={id} disabled={disabled}>
      {children}
    </button>
  )
}

const filters = [
  { id: 'all', label: '全部', matches: () => true },
  { id: 'pending', label: '待创作', matches: (topic: Topic) => !topic.hasDraft },
  { id: 'draft', label: '未发布', matches: (topic: Topic) => topic.hasDraft && !topic.published },
  { id: 'published', label: '已发布', matches: (topic: Topic) => topic.published },
] as const

export function Library({ data: { content, items, archived, busy } }: { data: LibraryData }) {
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all')
  const [query, setQuery] = useState('')
  const matchesFilter = filters.find(option => option.id === filter)?.matches ?? filters[0].matches
  const visible = items.filter(topic => matchesFilter(topic) && topic.title.toLowerCase().includes(query.trim().toLowerCase()))
  const opposite = content ? 'library' : 'content'

  return (
    <section className="ui-library" aria-label={content ? '内容列表' : '选题列表'}>
      <div className="ui-library-bar">
        <div className="ui-library-filters" role="group" aria-label="筛选状态">
          {filters.filter(option => !content || option.id !== 'pending').map(option => (
            <button type="button" key={option.id} className="ui-filter" aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>
              {option.label}<span>{items.filter(option.matches).length}</span>
            </button>
          ))}
        </div>
        <div className="ui-library-controls">
          <label className="ui-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="搜索标题" placeholder="搜索标题" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          {content
            ? <button type="button" className="ui-button" data-action="navigate" data-page={opposite}>去选题库 <ArrowRight size={14} aria-hidden="true" /></button>
            : <button type="button" className="ui-button ui-button-primary" data-action="add-topic" disabled={busy}><Plus size={16} aria-hidden="true" />添加选题</button>}
        </div>
      </div>
      {visible.length ? (
        <table className="ui-topic-table" role="table">
          <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">标题</th><th scope="col" role="columnheader">状态</th><th scope="col" role="columnheader">操作</th></tr></thead>
          <tbody role="rowgroup">
            {visible.map(topic => (
              <tr key={topic.id} role="row">
                <td role="cell">
                  <div className="ui-topic-name">
                    <strong>{topic.title}</strong>
                    {topic.format && <span>{topic.format}</span>}
                  </div>
                </td>
                <td role="cell">
                  <span className={`ui-status ui-status-${topic.published ? 'published' : topic.hasDraft ? 'draft' : 'pending'}`}>
                    {topic.published ? '已发布' : topic.hasDraft ? '未发布' : '待创作'}
                  </span>
                </td>
                <td role="cell" className="ui-topic-actions">
                  <TopicAction action="edit-topic" id={topic.id} disabled={busy}>
                    {topic.hasDraft ? (content ? '编辑内容' : '查看内容') : '开始创作'} <ArrowRight size={14} aria-hidden="true" />
                  </TopicAction>
                  {content && topic.canVisualize && (
                    <TopicAction action="topic-to-visual" id={topic.id} disabled={busy} primary>制作图文卡片</TopicAction>
                  )}
                  <details name="topic-actions" className="ui-row-menu">
                    <summary aria-label={`更多操作 · ${topic.title}`}><Ellipsis size={18} aria-hidden="true" /></summary>
                    <div onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open') }}>
                      <TopicAction action={content ? 'toggle-topic-published' : 'archive'} id={topic.id} disabled={busy}>
                        {content ? (topic.published ? '标记未发布' : '标记已发布') : '移入回收站'}
                      </TopicAction>
                    </div>
                  </details>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="ui-library-empty" aria-live="polite">
          <FileText size={24} aria-hidden="true" />
          <strong>{items.length ? '没有符合条件的记录' : content ? '还没有内容草稿' : '还没有选题'}</strong>
          {items.length ? (
            <button type="button" className="ui-button" onClick={() => { setQuery(''); setFilter('all') }}>清除筛选</button>
          ) : (
            <button type="button" className="ui-button" data-action="navigate" data-page={content ? 'library' : '3'}>{content ? '从选题开始创作' : '去生成选题'} <ArrowRight size={14} aria-hidden="true" /></button>
          )}
        </div>
      )}
      {!content && archived.length > 0 && (
        <details className="ui-archive">
          <summary><Archive size={15} aria-hidden="true" />回收站（{archived.length}）</summary>
          {archived.map(topic => <div className="plan-row" key={topic.id}><span>{topic.title}</span><TopicAction action="unarchive" id={topic.id} disabled={busy}>恢复</TopicAction></div>)}
        </details>
      )}
    </section>
  )
}
