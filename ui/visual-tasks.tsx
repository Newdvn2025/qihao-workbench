import { ArrowRight, Images, Plus } from 'lucide-react'

export type VisualTaskData = {
  loading: boolean
  failed: boolean
  tasks: { id: string; title: string; kind: string; status: string; time: number; editable: boolean }[]
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

export function VisualTasks({ data }: { data: VisualTaskData }) {
  return (
    <section className="ui-library visual-task-list" aria-label="视觉任务列表">
      <div className="ui-library-bar">
        <h2>视觉任务 <span>{data.tasks.length}</span></h2>
        <button type="button" className="ui-button ui-button-primary" data-action="new-visual-task">
          <Plus size={16} aria-hidden="true" /> 新建任务
        </button>
      </div>
      {data.loading ? (
        <div className="ui-library-empty" role="status">正在读取本机任务…</div>
      ) : data.failed ? (
        <div className="ui-library-empty" role="alert">
          <strong>暂时无法读取本机任务</strong>
          <button type="button" className="ui-button" data-action="visual-task-list">重试</button>
        </div>
      ) : data.tasks.length ? (
        <table className="ui-topic-table" role="table">
          <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">任务</th><th scope="col" role="columnheader">状态</th><th scope="col" role="columnheader">操作</th></tr></thead>
          <tbody role="rowgroup">
            {data.tasks.map(task => (
              <tr key={task.id} role="row">
                <td role="cell">
                  <div className="ui-topic-name">
                    <strong>{task.title}</strong>
                    <span>{task.kind} · {dateFormat.format(task.time)}</span>
                  </div>
                </td>
                <td role="cell"><span className={`ui-status ui-status-${task.status === '草稿' ? 'pending' : 'draft'}`}>{task.status}</span></td>
                <td role="cell" className="ui-topic-actions">
                  <button type="button" className="ui-button" data-action={task.editable ? 'open-visual-task' : 'visual-task-results'} data-id={task.id}>
                    {task.editable ? '打开任务' : '查看结果'} <ArrowRight size={14} aria-hidden="true" />
                  </button>
                  <button type="button" className="ui-button" data-action="confirm-remove-visual-task" data-id={task.id} aria-label={`删除任务 · ${task.title}`}>删除</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="ui-library-empty">
          <Images size={24} aria-hidden="true" />
          <strong>还没有视觉任务</strong>
          <span>新建任务，或从内容创作送一篇草稿过来。</span>
        </div>
      )}
    </section>
  )
}
