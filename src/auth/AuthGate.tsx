import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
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

  if (checking) return <div className="auth-screen"><div className="auth-card">Connecting to ERP…</div></div>
  if (!user) return <div className="auth-screen"><form className="auth-card" onSubmit={(event) => void submit(event)}>
    <div className="brand-mark">G</div>
    <h1>{needsSetup ? 'Set up your administrator' : 'Sign in to ERP'}</h1>
    <p>{needsSetup ? 'Create the first administrator password to secure this ERP.' : 'Use your organization account to continue.'}</p>
    {!needsSetup && <label className="form-row"><span>Email</span><input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
    <label className="form-row"><span>{needsSetup ? 'Administrator password' : 'Password'}</span><input type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} minLength={12} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
    {needsSetup && <label className="form-row"><span>Confirm password</span><input type="password" autoComplete="new-password" minLength={12} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>}
    {error && <p className="auth-error">{error}</p>}
    <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : needsSetup ? 'Create administrator' : 'Sign in'}</button>
    <small>Passwords must be at least 12 characters. Use the account password configured for your organization.</small>
  </form></div>
  return <AuthContext.Provider value={{ user, logout }}>{children}</AuthContext.Provider>
}
