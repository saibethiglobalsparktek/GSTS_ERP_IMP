import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, ArrowUpRight, Boxes, Clock3, ShieldCheck, Sparkles } from 'lucide-react'
import { api, AUTH_TOKEN_KEY, type AuthUser } from '../api/client'

interface AuthContextValue {
  user: AuthUser
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthGate')
  return context
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')

  useEffect(() => {
    let active = true
    async function initialize() {
      try {
        const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
        if (token) {
          try {
            const current = await api.currentUser()
            if (active) { setUser(current); setNeedsSetup(false); setChecking(false); return }
          } catch { sessionStorage.removeItem(AUTH_TOKEN_KEY) }
        }
        const status = await api.authStatus()
        if (active) { setNeedsSetup(status.needsSetup); setChecking(false) }
      } catch (err) {
        if (active) { setError(err instanceof Error ? err.message : 'Could not connect to the ERP API'); setChecking(false) }
      }
    }
    void initialize()
    function onAuthExpired() {
      setUser(null)
      setPassword('')
      setConfirmation('')
      void api.authStatus()
        .then((status) => setNeedsSetup(status.needsSetup))
        .catch(() => setNeedsSetup(false))
    }
    window.addEventListener('forge-erp-auth-expired', onAuthExpired)
    return () => {
      active = false
      window.removeEventListener('forge-erp-auth-expired', onAuthExpired)
    }
  }, [])

  async function logout() {
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    setUser(null)
    setPassword('')
    setConfirmation('')
    setError('')
    try {
      const status = await api.authStatus()
      setNeedsSetup(status.needsSetup)
    } catch {
      setNeedsSetup(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (needsSetup && password !== confirmation) { setError('The passwords do not match'); return }
    setBusy(true)
    try {
      const result = needsSetup
        ? await api.setupAdmin({ password })
        : await api.login({ email, password })
      sessionStorage.setItem(AUTH_TOKEN_KEY, result.token)
      setNeedsSetup(false)
      setUser(result.user)
    } catch (err) { setError(err instanceof Error ? err.message : 'Sign in failed') }
    finally { setBusy(false) }
  }

  if (checking) return <div className="auth-screen"><div className="auth-loading"><span className="brand-mark">G</span><span>Connecting to your workspace...</span></div></div>
  if (!user) return <main className="auth-screen">
    <div className="auth-layout">
      <section className="auth-story" aria-label="GSTS ERP overview">
        <div className="auth-brand"><span className="brand-mark">G</span><span><strong>GSTS</strong><small>BUSINESS OPERATIONS</small></span></div>
        <div className="auth-story-copy">
          <span className="auth-eyebrow"><span className="status-dot" /> ONE CONNECTED WORKSPACE</span>
          <h1>Run your business<br /><em>with clarity.</em></h1>
          <p>Bring your people, inventory, orders and field operations together in one secure place.</p>
        </div>
        <div className="auth-ops" aria-label="Business modules">
          <div><span className="ops-icon"><ArrowUpRight aria-hidden="true" /></span><span><strong>Operations</strong><small>Orders and field service</small></span><span className="ops-arrow"><ArrowRight aria-hidden="true" /></span></div>
          <div><span className="ops-icon"><Boxes aria-hidden="true" /></span><span><strong>Resources</strong><small>Inventory and purchasing</small></span><span className="ops-arrow"><ArrowRight aria-hidden="true" /></span></div>
          <div><span className="ops-icon"><Clock3 aria-hidden="true" /></span><span><strong>Relationships</strong><small>Customers and contracts</small></span><span className="ops-arrow"><ArrowRight aria-hidden="true" /></span></div>
        </div>
        <div className="auth-story-footer"><span>GSTS CUSTOM ERP</span><span>BUILT FOR THE WORK THAT MOVES YOU</span></div>
      </section>
      <section className="auth-panel-wrap">
        <form className="auth-card" onSubmit={(event) => void submit(event)}>
          <div className="auth-mobile-brand"><span className="brand-mark">G</span><strong>GSTS <small>ERP</small></strong></div>
          <div className="auth-heading">
            <span className="auth-kicker">{needsSetup ? 'WORKSPACE SECURITY' : 'WELCOME BACK'}</span>
            <h2>{needsSetup ? 'Set up your workspace' : 'Sign in to your account'}</h2>
            <p>{needsSetup ? 'Create the first administrator password to secure your organization.' : 'Enter your work credentials to continue to GSTS Custom ERP.'}</p>
          </div>
          {needsSetup && <div className="setup-note"><Sparkles aria-hidden="true" /><span><strong>First time here?</strong><small>Create a secure password for your workspace administrator.</small></span></div>}
          {!needsSetup && <label className="form-row"><span>Work email</span><input type="email" autoComplete="username" placeholder="name@company.com" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
          <label className="form-row"><span>{needsSetup ? 'Administrator password' : 'Password'}</span><input type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} minLength={12} placeholder={needsSetup ? 'At least 12 characters' : 'Enter your password'} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {needsSetup && <label className="form-row"><span>Confirm password</span><input type="password" autoComplete="new-password" minLength={12} placeholder="Enter the password again" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="btn btn-primary auth-submit" type="submit" disabled={busy}><span>{busy ? 'Please wait...' : needsSetup ? 'Create administrator account' : 'Sign in securely'}</span><ArrowRight aria-hidden="true" /></button>
          <div className="auth-secure"><ShieldCheck aria-hidden="true" /> Secure, organization-managed access</div>
          <small className="auth-help">{needsSetup ? 'Use at least 12 characters and store your password safely.' : 'Need access? Contact your organization administrator.'}</small>
        </form>
        <footer className="auth-panel-footer"><span>&#169; {new Date().getFullYear()} GSTS Custom ERP</span><span>Private business workspace</span></footer>
      </section>
    </div>
  </main>
  return <AuthContext.Provider value={{ user, logout }}>{children}</AuthContext.Provider>
}
