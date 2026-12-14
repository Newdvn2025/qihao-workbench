import { Check, Images, ListTodo, PanelTop, SquarePen } from 'lucide-react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { Library, type LibraryData } from './library'
import { VisualTasks, type VisualTaskData } from './visual-tasks'
import { Account } from './account'
import './workbench.css'

type Status = {
  complete: boolean[]
  saved: boolean
  failed: boolean
}

type Process = {
  label: string
  active: string
  items: { id: string; label: string; done: boolean; disabled: boolean }[]
}

type WorkbenchView = {
  page: number | 'library' | 'content' | 'editor' | 'visual-prompt'
  title: string
  subtitle: string
  planName: string
  steps: { title: string; shortTitle: string }[]
  resume: number
  status: Status
  aiOffline: boolean
  processing?: { label: string; saved: boolean }
  error: string
  hasFooter: boolean
  process?: Process
  html?: string
  library?: LibraryData
  visualTasks?: VisualTaskData
}

const workspaceNav = [
  { page: 'library', title: '选题库', icon: ListTodo },
  { page: 'content', title: '内容创作', icon: SquarePen },
  { page: 'visual-prompt', title: '视觉输出', icon: Images },
] as const

function Workbench({ view, legacyRender }: { view: WorkbenchView; legacyRender: number }) {
  const step = typeof view.page === 'number' ? view.page : undefined
  const numeric = step !== undefined
  const mobileNav = [
    { page: numeric ? view.page : view.resume, title: '工作台', icon: PanelTop },
    ...workspaceNav,
  ]
  const isActive = (page: string | number) => view.page === page || (view.page === 'editor' && page === 'content')

  return (
    <>
      <header className="topbar" inert={Boolean(view.processing)}>
        <a className="brand" href={location.pathname}>
          <img className="brand-icon" src="/assets/brand/jinghong-pixel-orb.svg" width="32" height="32" alt="" />
          起号工作台
        </a>
        <div className="top-actions">
          {view.aiOffline && <span className="ui-status ui-status-pending">AI 暂不可用</span>}
          <Account />
          <a className="ui-home-link" href="https://aigchong.cn/">净弘的官网 ↗</a>
        </div>
      </header>
      <div className="shell" data-view={numeric ? 'workflow' : view.page}>
        <aside className="sidebar" inert={Boolean(view.processing)}>
          <div className="ui-project">
            <p className="plan-label">当前计划</p>
            <div className="plan-name">
              <span title={view.planName}>{view.planName}</span>
              <button type="button" data-action="plans">切换</button>
            </div>
          </div>
          <nav className="sidebar-tools" aria-label="创作工作区">
            <p className="ui-nav-label">创作工作区</p>
            {!numeric && (
              <button type="button" data-action="navigate" data-page={view.resume}>
                <PanelTop size={17} aria-hidden="true" />返回起号流程
              </button>
            )}
            {workspaceNav.map(({ page, title, icon: Icon }) => (
              <button key={page} type="button" className={isActive(page) ? 'active' : ''} data-action="navigate" data-page={page} aria-current={isActive(page) ? 'page' : undefined}>
                <Icon size={17} aria-hidden="true" />
                {title}
              </button>
            ))}
          </nav>
          <p className="ui-privacy">资料保存在当前浏览器。使用 AI 时，本次任务所需资料会发送给模型服务。<br />
            <a href="./privacy/">隐私政策</a> · <a href="./terms/">使用条款</a>
          </p>
        </aside>
        <main inert={Boolean(view.processing)} className={`workspace${view.hasFooter ? ' has-step-footer' : ''}`} id="workspace" tabIndex={-1}>
          {numeric && (
            <nav className="ui-workflow-nav step-list" aria-label="起号流程">
              {view.steps.map((step, index) => (
                <button
                  key={step.title}
                  type="button"
                  className={['step', isActive(index) && 'active', view.status.complete[index] && 'complete'].filter(Boolean).join(' ')}
                  data-action="navigate"
                  data-page={index}
                  aria-current={isActive(index) ? 'step' : undefined}
                  aria-label={view.status.complete[index] ? step.title + '，已完成' : step.title}
                >
                  <span className="num" aria-hidden="true">{view.status.complete[index] ? <Check size={13} /> : index + 1}</span>
                  <strong><span className="ui-full-step">{step.title}</span><span className="ui-short-step">{step.shortTitle}</span></strong>
                </button>
              ))}
            </nav>
          )}
          <header className="ui-page-header">
            <p className="breadcrumb">{step !== undefined ? `起号流程 · ${step + 1} / ${view.steps.length}` : '创作工作区'}</p>
            <div className="title-row">
              <h1>{view.title}</h1>
              <span className={`save-state${view.status.failed ? ' failed' : ''}`} role="status">
                {view.status.failed ? '保存失败' : view.status.saved ? <><Check size={14} aria-hidden="true" /> 本机已保存</> : '仅保存在本机'}
              </span>
            </div>
            {view.subtitle && <p className="lead">{view.subtitle}</p>}
          </header>
          {view.process && (
            <nav className="ui-process" aria-label={view.process.label}>
              <ol style={{ gridTemplateColumns: `repeat(${view.process.items.length}, minmax(0, 1fr))` }}>
                {view.process.items.map((item, index) => (
                  <li key={item.id}>
                    <button type="button" data-action="flow-step" data-id={item.id}
                      aria-current={view.process?.active === item.id ? 'step' : undefined} disabled={item.disabled}>
                      <span aria-hidden="true">{item.done ? <Check size={12} /> : index + 1}</span>{item.label}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
          {view.status.failed && (
            <div className="notice error storage-error" role="alert">浏览器未能保存刚才的修改。请保留此页面，检查存储空间后重新编辑以重试保存。</div>
          )}
          {view.error && (
            <div className="notice error" role="alert">
              <span>{view.error}</span>
              {view.error.startsWith('请先登录') ?
                <button type="button" className="secondary" onClick={() => document.getElementById('qihao-account')?.click()}>去登录</button> :
                <button type="button" className="secondary" data-action="dismiss-error">关闭</button>}

            </div>
          )}
          <div className="layout">
            {view.library && <Library key={view.page} data={view.library} />}
            {view.visualTasks && <VisualTasks data={view.visualTasks} />}
            {/* Existing pages stay mounted on save so their fields keep focus and cursor position. */}
            {view.html !== undefined && <div key={legacyRender} dangerouslySetInnerHTML={{ __html: view.html }} />}
          </div>
        </main>
      </div>
      <nav className="mobile-tabs" aria-label="主要功能" inert={Boolean(view.processing)}>
        {mobileNav.map(({ page, title, icon: Icon }) => (
          <button key={title} type="button" className={isActive(page) ? 'active' : ''} data-action="navigate" data-page={page} aria-current={isActive(page) ? 'page' : undefined}>
            <Icon size={20} aria-hidden="true" /><span>{title}</span>
          </button>
        ))}
      </nav>
      {view.processing && (
        <div className="ai-processing-backdrop">
          <section className="ai-loading ai-processing" role="dialog" aria-modal="true" aria-label="AI 正在处理">
            <div className="ui-spinner" aria-hidden="true" />
            <div className="ai-loading-copy" role="status">
              <strong>{view.processing.label}</strong>
              <p>{view.processing.saved ? '已填写的内容已保存。' : '结果生成后会自动显示。'}</p>
            </div>
            <button type="button" className="secondary" data-action="cancel">取消生成</button>
          </section>
        </div>
      )}
    </>
  )
}

let root: Root
let view: WorkbenchView
let legacyRender = 0

export function renderWorkbench(container: HTMLElement, next: WorkbenchView) {
  root ??= createRoot(container)
  view = next
  legacyRender += 1
  flushSync(() => root.render(<Workbench view={view} legacyRender={legacyRender} />))
}

export function updateWorkbenchStatus(status: Status, process?: Process) {
  if (!root) return
  view = { ...view, status, process }
  flushSync(() => root.render(<Workbench view={view} legacyRender={legacyRender} />))
}
