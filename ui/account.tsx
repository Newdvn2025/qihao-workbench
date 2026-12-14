import { GitBranch, LogIn, Mail, ShieldCheck, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

type ProOrder = { number: string; amount: string; paidAt: string | null }
type ProStatus = { order?: ProOrder | null; available?: boolean; active?: boolean; action?: string; fields?: Record<string, string>; error?: string }

function ProUpgrade() {
  const [status, setStatus] = useState<ProStatus>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const returned = new URLSearchParams(location.search).get('pro') === 'return'

  async function refresh() {
    const response = await fetch('/api/qihao/pro')
    if (!response.ok) throw new Error('暂时无法查询 Pro 状态')
    const data: ProStatus = await response.json()
    setStatus(data)
    setMessage(returned && data.available && !data.active ? '等待收款确认。如果已付款，请稍后刷新状态。' : '')
  }

  useEffect(() => { void refresh().catch(() => setMessage('暂时无法查询支付状态，请关闭后重试。')) }, [])

  async function checkout() {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/qihao/pro', { method: 'POST' })
      const data: ProStatus = await response.json()
      if (!response.ok) throw new Error(data.error || '暂时无法发起支付')
      if (data.active) { setStatus(data); return }
      if (data.action !== 'https://xrpay.xymzf.cn/xpay/epay/submit.php' || !data.fields) throw new Error('支付地址无效')
      const form = document.createElement('form')
      form.method = 'post'
      form.action = data.action
      for (const [name, value] of Object.entries(data.fields)) {
        const field = document.createElement('input')
        field.type = 'hidden'
        field.name = name
        field.value = value
        form.append(field)
      }
      document.body.append(form)
      form.submit()
      form.remove()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '暂时无法发起支付')
    } finally {
      setBusy(false)
    }
  }

  async function copyOrderNumber(number: string) {
    try {
      await navigator.clipboard.writeText(number)
      setMessage('已复制订单号。')
    } catch {
      setMessage('请选中订单号后手动复制。')
    }
  }

  if (!status?.available) return <p role="status">
    {message || (status ? '支付准备中' : '正在查询支付状态…')}
  </p>
  const order = status.order
  return <div className="account-form">
    {status.active ? <p role="status">Pro 已开通</p> : <>
      {!returned && <button type="button" className="primary account-submit" disabled={busy} onClick={() => void checkout()}>
        {busy ? '正在打开收银台…' : '¥1 解锁 Pro'}
      </button>}
      {returned && <button type="button" className="secondary" onClick={() => void refresh().catch(() => setMessage('暂时无法查询 Pro 状态'))}>
        刷新支付状态
      </button>}
    </>}
    {order && <section className="account-code">
      <strong>我的订单</strong>
      <span>{status.active ? '实付' : '应付'} ¥{order.amount} · {status.active ? '已支付' : '待支付'}</span>
      <span>商户订单号</span>
      <code style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{order.number}</code>
      <button type="button" className="secondary" onClick={() => void copyOrderNumber(order.number)}>复制订单号</button>
    </section>}
    {message && <p role="status">{message}</p>}
  </div>
}

type Provider = 'google' | 'github'
type Mode = 'login' | 'register'
type Status = { configured: boolean; email: string | null; siteKey?: string; providers?: Provider[] }
type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string
  execute: (id: string) => void
  remove: (id: string) => void
}
type ChallengeAttempt = { resolve: (token: string) => void; reject: (error: Error) => void }
const endpoint = '/api/qihao/auth'
const providers: Record<Provider, string> = { google: 'Google', github: 'GitHub' }
const turnstileWindow = window as Window & { turnstile?: Turnstile }
let turnstileReady: Promise<Turnstile> | undefined

function loadTurnstile(): Promise<Turnstile> {
  if (turnstileWindow.turnstile) return Promise.resolve(turnstileWindow.turnstile)
  return turnstileReady ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    function failed() {
      window.clearTimeout(timeout)
      script.remove()
      reject(new Error('人机验证未能加载'))
    }
    const timeout = window.setTimeout(failed, 12000)
    script.onload = () => {
      if (!turnstileWindow.turnstile) { failed(); return }
      window.clearTimeout(timeout)
      resolve(turnstileWindow.turnstile)
    }
    script.onerror = failed
    document.head.append(script)
  }).catch(error => { turnstileReady = undefined; throw error })
}

function Challenge({ siteKey, attempt }: { siteKey: string; attempt: ChallengeAttempt }) {
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    let widget: { client: Turnstile; id: string } | undefined
    function fail(message: string) {
      if (active) attempt.reject(new Error(message))
    }
    function timedOut() {
      fail('人机验证超时，请重试。')
    }
    let timeout = window.setTimeout(timedOut, 15000)
    loadTurnstile().then(client => {
      if (!active || !container.current) return
      widget = { client, id: client.render(container.current, {
        sitekey: siteKey, action: 'qihao_auth', theme: 'dark', size: 'flexible', language: 'zh-cn',
        execution: 'execute', appearance: 'interaction-only',
        retry: 'never', 'refresh-expired': 'never', 'refresh-timeout': 'never',
        callback: (token: string) => { if (active) attempt.resolve(token) },
        'response-field': false,
        'before-interactive-callback': () => {
          window.clearTimeout(timeout)
          timeout = window.setTimeout(timedOut, 90000)
        },
        'expired-callback': () => fail('人机验证已过期，请重试。'),
        'timeout-callback': timedOut,
        'error-callback': () => { fail('人机验证未完成，请重试。'); return true },
      }) }
      client.execute(widget.id)
    }).catch(() => fail('无法连接人机验证服务，请重试。'))
    return () => {
      active = false
      window.clearTimeout(timeout)
      if (widget) widget.client.remove(widget.id)
    }
  }, [siteKey, attempt])
  return <div className="account-challenge">
    <p className="account-hint" role="status">正在进行人机验证…</p>
    <div ref={container} />
    <button className="account-text-button" type="button" onClick={() => attempt.reject(new Error('已取消本次人机验证。'))}>取消验证</button>
  </div>
}

async function accountRequest<T>(data?: object): Promise<T> {
  const response = await fetch(endpoint, data ? {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data)
  } : { cache: 'no-store' })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '登录服务暂不可用')
  return result
}

export function Account() {
  const dialog = useRef<HTMLDialogElement>(null)
  const codeInput = useRef<HTMLInputElement>(null)
  const running = useRef(false)
  const [upgrade, setUpgrade] = useState(false)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [challenge, setChallenge] = useState<ChallengeAttempt | null>(null)
  const [pending, setPending] = useState('')
  const [retryAt, setRetryAt] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const registered = mode === 'register'
  const busy = Boolean(pending)
  const activeProviders = status?.providers || []

  useEffect(() => {
    let active = true
    accountRequest<Status>().then(result => { if (active) setStatus(result) }).catch(() => {})
    const url = new URL(location.href)
    if (url.searchParams.get('login') === 'retry') {
      url.searchParams.delete('login')
      history.replaceState(null, '', url)
      setError('第三方登录没有完成，请重试或改用邮箱。')
      dialog.current?.showModal()
      setOpen(true)
    }
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!retryAt) return
    const update = () => {
      const remaining = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) setRetryAt(0)
    }
    update()
    const timer = window.setInterval(update, 1000)
    return () => window.clearInterval(timer)
  }, [retryAt])

  useEffect(() => {
    if (open && sent) codeInput.current?.focus()
  }, [open, sent])

  function showAccount(forUpgrade = false) {
    setUpgrade(forUpgrade)
    setError('')
    dialog.current?.showModal()
    setOpen(true)
    if (!status) accountRequest<Status>().then(setStatus).catch(() => setError('暂时无法读取登录状态'))
  }

  async function validateVisitor() {
    if (!status?.siteKey) throw new Error('人机验证服务暂不可用。')
    try {
      return await new Promise<string>((resolve, reject) => setChallenge({ resolve, reject }))
    } finally {
      setChallenge(null)
    }
  }

  function changeMode(next: Mode) {
    if (mode === next) return
    setMode(next)
    setInviteCode('')
    editEmail()
  }

  function editEmail() {
    setSent(false)
    setCode('')
    setError('')
  }

  async function run(action: 'send' | 'verify' | 'sign-out' | Provider) {
    if (running.current || (action === 'send' && retryAt > Date.now())) return
    running.current = true
    setPending(action)
    setError('')
    try {
      if (action === 'send') {
        const captchaToken = await validateVisitor()
        await accountRequest({ action, email, mode, captchaToken, ...(registered ? { inviteCode } : {}) })
        setCode('')
        setSent(true)
        setSeconds(60)
        setRetryAt(Date.now() + 60000)
      } else if (action === 'google' || action === 'github') {
        const captchaToken = await validateVisitor()
        const { url } = await accountRequest<{ url: string }>({
          action: 'oauth', provider: action, captchaToken, entry: location.pathname === '/tools/qihao/' ? 'legacy' : 'root'
        })
        location.assign(url)
      } else {
        const result = await accountRequest<Status>({ action, email, token: code })
        setStatus(current => ({ ...current, ...result }))
        editEmail()
        setInviteCode('')
        if (!upgrade) dialog.current?.close()
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '操作失败，请重试')
    } finally {
      running.current = false
      setPending('')
    }
  }

  async function pasteCode() {
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (!/^[0-9]{6,10}$/.test(text)) throw new Error()
      setCode(text)
      setError('')
    } catch {
      setError('请复制邮件里的数字验证码，或长按输入框手动粘贴。')
    }
    codeInput.current?.focus()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void run(sent ? 'verify' : 'send')
  }

  useEffect(() => {
    if (status?.email && new URLSearchParams(location.search).get('pro') === 'return') {
      document.getElementById('qihao-upgrade')?.click()
    }
  }, [status?.email])

  return <>
    <button type="button" className="ui-button account-button" id="qihao-upgrade" onClick={() => showAccount(true)}>
      ¥1 解锁 Pro
    </button>
    <button type="button" className="ui-button account-button" id="qihao-account" onClick={() => showAccount()}>
      <LogIn size={15} aria-hidden="true" /> {status?.email ? '账号' : '登录 / 注册'}
    </button>
    <dialog ref={dialog} className="account-dialog" aria-labelledby="account-title" onClose={() => setOpen(false)}
      onCancel={event => { if (busy) event.preventDefault() }}>
      <div className="modal-head account-head">
        <div className="account-icon"><Mail size={21} aria-hidden="true" /></div>
        <button type="button" aria-label="关闭" onClick={() => dialog.current?.close()} disabled={busy}><X size={20} /></button>
      </div>
      <h2 id="account-title">{upgrade ? '¥1 解锁 Pro' : status?.email ? '我的账号' : registered ? '创建账号' : '登录工作台'}</h2>
      {upgrade && !status?.email && <p>登录或注册后，可为当前账号开通 Pro。</p>}
      {status?.email ? <>
        <p>{status.email}</p>
        {open && <ProUpgrade />}
        <p>创作资料目前保存在此浏览器。</p>
        <button type="button" className="secondary" onClick={() => void run('sign-out')} disabled={busy}>退出登录</button>
      </> : status?.configured ? <>
        <div className="account-switch" role="group" aria-label="选择登录或注册">
          <button type="button" aria-pressed={!registered} onClick={() => changeMode('login')} disabled={busy}>登录</button>
          <button type="button" aria-pressed={registered} onClick={() => changeMode('register')} disabled={busy}>注册</button>
        </div>
        {status.siteKey ? <form className="account-form" onSubmit={submit}>
          {sent && <p className="account-sent" role="status">验证码已发送至 <strong>{email}</strong>。</p>}
          {!sent && <label className="field">
            <span className="field-title">邮箱</span>
            <input type="email" autoComplete="email" maxLength={254} placeholder="name@example.com" required
              value={email} onChange={event => setEmail(event.target.value)} disabled={busy} />
          </label>}
          {registered && !sent && <label className="field">
            <span className="field-title">邀请码</span>
            <input type="password" autoComplete="off" maxLength={64} placeholder="输入注册邀请码" required
              value={inviteCode} onChange={event => setInviteCode(event.target.value)} disabled={busy} />
          </label>}
          {sent && <div className="account-code">
            <label className="field-title" htmlFor="qihao-email-code">邮箱验证码</label>
            <div className="account-code-controls">
            <input id="qihao-email-code" ref={codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}"
              maxLength={10} placeholder="输入邮件中的验证码" required value={code}
              onChange={event => setCode(event.target.value.replace(/\D/g, ''))} disabled={busy} />
              <button type="button" className="secondary" onClick={() => void pasteCode()} disabled={busy}>粘贴验证码</button>
            </div>
          </div>}
          {challenge && <Challenge siteKey={status.siteKey} attempt={challenge} />}
          <button type="submit" className="primary account-submit" disabled={busy || (sent ? code.length < 6 : seconds > 0)}>
            {challenge ? '正在进行人机验证…' : pending === 'send' ? '正在发送…' : pending === 'verify' ? '正在验证…'
              : sent ? registered ? '验证并注册' : '验证并登录'
              : seconds > 0 ? seconds + ' 秒后可发送' : '发送邮箱验证码'}
          </button>
          {sent && <div className="account-links">
            <button type="button" className="account-text-button" disabled={busy || seconds > 0}
              onClick={() => void run('send')}>
              {seconds > 0 ? seconds + ' 秒后可重发' : '重新发送'}
            </button>
            <button type="button" className="account-text-button" onClick={editEmail} disabled={busy}>更换邮箱</button>
          </div>}
        </form> : <p>邮箱登录正在准备中，请稍后再试。</p>}
        {!registered && !sent && <div className="account-social">
          <div className="account-divider"><span>或使用第三方账号</span></div>
          {(['google', 'github'] as const).map(provider => {
            const enabled = activeProviders.includes(provider)
            return <button key={provider} type="button" className="secondary account-provider"
              disabled={busy || !enabled || !status.siteKey} onClick={() => void run(provider)}>
              {provider === 'github' ? <GitBranch size={17} aria-hidden="true" /> : <span aria-hidden="true" className="account-google">G</span>}
              <span>{pending === provider ? '正在跳转…' : '使用 ' + providers[provider] + ' 继续'}</span>
              {!enabled && <small>暂未开放</small>}
            </button>
          })}
          {activeProviders.length > 0 && <p className="account-hint"><ShieldCheck size={14} /> 点击后将进行人机验证。首次使用会创建账号。</p>}
        </div>}
        <div className="account-legal">
          <a href="./privacy/" target="_blank" rel="noopener">隐私政策</a>
          <a href="./terms/" target="_blank" rel="noopener">使用条款</a>
        </div>
      </> : <p>{status ? '登录服务暂不可用。你仍可编辑本机草稿。' : '正在检查登录服务…'}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </dialog>
  </>
}
