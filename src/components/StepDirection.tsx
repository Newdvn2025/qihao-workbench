import { ArrowRight, Check, Compass, Sparkles } from 'lucide-react'
import type { DirectionProfile, DirectionSuggestion } from '../types'

interface Props {
  direction: DirectionProfile
  busy: boolean
  onChange: (patch: Partial<DirectionProfile>) => void
  onSuggest: () => Promise<void>
  onAdoptSuggestion: (item: DirectionSuggestion) => void
  onNext: () => void
}

const QUICK_EXAMPLES = [
  '我是做互联网运营的，平时爱研究 AI 提效工具，想教职场人用 AI 少加班',
  '我是宝妈兼自由职业，擅长极简收纳和低成本家居改造，想记录真实小家升级',
  '我是程序员，正在业余做独立开发和小产品，想分享从 0 到 1 的真实踩坑复盘',
]

export function StepDirection({
  direction,
  busy,
  onChange,
  onSuggest,
  onAdoptSuggestion,
  onNext,
}: Props) {
  const canProceed = Boolean(direction.niche.trim())

  return (
    <div className="step-container">
      <div className="step-header">
        <div>
          <span className="step-kicker">第 1 步 · 1 分钟定方向</span>
          <h1>先明确你要写什么赛道</h1>
          <p className="muted">
            不用做冗长的问卷。写一句你的经历或想做的事让 AI 帮你提炼 3 个方向，或者直接填写下方定位开始找选题。
          </p>
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <Sparkles size={17} className="accent-icon" />
            <span>还没想清楚？用一句话让 AI 帮你拆出 3 个方向</span>
          </div>
        </div>

        <textarea
          rows={3}
          placeholder="例如：我是做了 5 年设计的打工人，平时喜欢研究 AI 辅助出图和效率工具，想下班后做个小红书账号接单或卖模板..."
          value={direction.rawIdea}
          disabled={busy}
          onChange={(e) => onChange({ rawIdea: e.target.value })}
        />

        <div className="example-row">
          <span className="muted-sm">试试示例：</span>
          {QUICK_EXAMPLES.map((ex, i) => (
            <button
              key={i}
              type="button"
              className="mini-chip"
              disabled={busy}
              onClick={() => onChange({ rawIdea: ex })}
            >
              示例 {i + 1}
            </button>
          ))}
        </div>

        <div className="card-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !direction.rawIdea.trim()}
            onClick={() => void onSuggest()}
          >
            <Sparkles size={15} />
            {busy ? 'AI 正在提炼方向...' : 'AI 帮我提炼 3 个方向'}
          </button>
        </div>

        {direction.suggestions.length > 0 && (
          <div className="suggestion-grid">
            {direction.suggestions.map((item) => {
              const adopted =
                direction.niche === item.niche && direction.angle === item.angle
              return (
                <article
                  key={item.id}
                  className={`suggestion-card ${adopted ? 'picked' : ''}`}
                >
                  <div className="suggestion-top">
                    <h3>{item.niche}</h3>
                    {adopted && (
                      <span className="tag-pill success">
                        <Check size={12} /> 已采用
                      </span>
                    )}
                  </div>
                  <p className="suggestion-angle">{item.angle}</p>
                  <dl className="suggestion-meta">
                    <div>
                      <dt>目标读者</dt>
                      <dd>{item.audience}</dd>
                    </div>
                    <div>
                      <dt>适合原因</dt>
                      <dd>{item.why}</dd>
                    </div>
                    <div>
                      <dt>首篇示例</dt>
                      <dd>{item.sampleTopic}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    className={adopted ? 'btn-secondary full' : 'btn-primary full'}
                    onClick={() => onAdoptSuggestion(item)}
                  >
                    {adopted ? '已填入下方定位' : '采用这个方向'}
                  </button>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <Compass size={17} className="accent-icon" />
            <span>你的当前账号定位（可随时微调）</span>
          </div>
        </div>

        <div className="form-grid">
          <div className="field-block">
            <label className="field-label" htmlFor="dir-niche">
              赛道 / 主题方向 *
            </label>
            <input
              id="dir-niche"
              type="text"
              placeholder="例如：职场 AI 提效实操 / 独立开发成长日记"
              value={direction.niche}
              onChange={(e) => onChange({ niche: e.target.value })}
            />
          </div>

          <div className="field-block">
            <label className="field-label" htmlFor="dir-audience">
              写给谁看（目标读者）
            </label>
            <input
              id="dir-audience"
              type="text"
              placeholder="例如：每天写周报做 PPT 到崩溃的职场新人"
              value={direction.audience}
              onChange={(e) => onChange({ audience: e.target.value })}
            />
          </div>

          <div className="field-block full-span">
            <label className="field-label" htmlFor="dir-angle">
              一句话核心定位（帮读者解决什么问题）
            </label>
            <input
              id="dir-angle"
              type="text"
              placeholder="例如：用 3 分钟看懂的 AI 工作流，帮普通打工人每天早下班 1 小时"
              value={direction.angle}
              onChange={(e) => onChange({ angle: e.target.value })}
            />
          </div>

          <div className="field-block full-span">
            <label className="field-label" htmlFor="dir-tone">
              期望表达风格
            </label>
            <input
              id="dir-tone"
              type="text"
              placeholder="例如：真诚接地气、有具体案例和数据、少说教"
              value={direction.tone}
              onChange={(e) => onChange({ tone: e.target.value })}
            />
          </div>
        </div>

        <div className="card-actions end">
          <button
            type="button"
            className="btn-primary btn-lg"
            disabled={!canProceed}
            onClick={onNext}
          >
            下一步：去找适合我的选题 <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </div>
  )
}
