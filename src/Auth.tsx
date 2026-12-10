import { createContext, useContext, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { authApi, clearAccessToken, getAccessToken, setAccessToken, setUnauthorizedHandler } from './api'
import type { AuthProfile, AuthenticatedUser } from './types'
import { Banner, Btn, Field, inp } from './ui'

type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'error'
type AuthContextValue = {
  status: AuthStatus
  profile: AuthProfile | null
  error: string
  login: (identity: string, password: string) => Promise<void>
  register: (body: { username: string; email: string; password: string }) => Promise<AuthenticatedUser>
  logout: () => void
  refreshMe: () => Promise<AuthProfile>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [profile, setProfile] = useState<AuthProfile | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setUnauthorizedHandler(() => {
      queryClient.clear()
      setProfile(null)
      setStatus('anonymous')
      setError('Sesi berakhir atau tidak berlaku. Silakan masuk kembali.')
      if (location.hash !== '#login') location.hash = '#login'
    })
    const token = getAccessToken()
    if (!token) {
      setStatus('anonymous')
      return () => { active = false; setUnauthorizedHandler(undefined) }
    }
    setStatus('loading')
    authApi.me().then((result) => {
      if (!active) return
      setProfile(result)
      setError('')
      setStatus('authenticated')
    }).catch((cause: Error) => {
      if (!active || !getAccessToken()) return
      setError(`Tidak dapat memverifikasi sesi: ${cause.message}`)
      setStatus('error')
    })
    return () => { active = false; setUnauthorizedHandler(undefined) }
  }, [queryClient])

  const refreshMe = async () => {
    const result = await authApi.me()
    setProfile(result)
    setStatus('authenticated')
    setError('')
    return result
  }
  const login = async (identity: string, password: string) => {
    const result = await authApi.login({ username_or_email: identity.trim(), password })
    setAccessToken(result.access_token)
    try {
      await refreshMe()
    } catch (cause) {
      clearAccessToken()
      setProfile(null)
      setStatus('anonymous')
      throw cause
    }
  }
  const register = (body: { username: string; email: string; password: string }) => authApi.register(body)
  const logout = () => {
    clearAccessToken()
    queryClient.clear()
    setProfile(null)
    setError('')
    setStatus('anonymous')
    if (location.hash !== '#login') location.hash = '#login'
  }
  const value = useMemo(() => ({ status, profile, error, login, register, logout, refreshMe }), [status, profile, error])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}

export function useFeature(featureKey: string) {
  const { profile } = useAuth()
  const raw = profile?.feature_entitlements[featureKey]
  const numeric = raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : null
  const enabled = raw === 'true' || (numeric !== null && numeric > 0)
  return { raw, enabled, limit: numeric }
}

export function SubscriptionOverview() {
  const { profile } = useAuth()
  return (
    <section className="mb-5 rounded-lg bg-surface p-4 ring-1 ring-line" aria-label="Subscription dan feature entitlements">
      <h2 className="font-semibold">Subscription & fitur</h2>
      {profile?.subscription ? (
        <>
          <p className="mt-1 text-sm text-soft">
            {profile.subscription.plan?.name ?? 'Plan tidak tersedia'} · status {profile.subscription.status} · mulai {new Date(profile.subscription.starts_at).toLocaleString('id-ID')} · berakhir {new Date(profile.subscription.expires_at).toLocaleString('id-ID')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(profile.feature_entitlements).map(([key, raw]) => {
              const numeric = /^\d+$/.test(raw) ? Number(raw) : null
              const enabled = raw === 'true' || (numeric !== null && numeric > 0)
              return <span key={key} className={`rounded-full px-2.5 py-1 text-xs ${enabled ? 'bg-emerald-500/15 text-emerald-200' : 'bg-raised text-muted'}`}>
                <span className="font-mono">{key}</span>: {raw === 'true' ? 'aktif' : raw === 'false' ? 'nonaktif' : numeric !== null ? `kuota/nilai ${numeric}` : raw}
              </span>
            })}
            {!Object.keys(profile.feature_entitlements).length && <span className="text-sm text-muted">Belum ada entitlement pada subscription ini.</span>}
          </div>
        </>
      ) : <p className="mt-1 text-sm text-amber-200">Tidak ada subscription aktif. Fitur berlangganan mungkin tidak tersedia.</p>}
    </section>
  )
}

export function AuthScreen({ mode }: { mode: 'login' | 'register' }) {
  const { login, register, error: sessionError } = useAuth()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState(() => location.hash.includes('registered=1') ? 'Registrasi berhasil. Silakan masuk menggunakan akun yang baru dibuat.' : '')
  const [error, setError] = useState('')
  const [values, setValues] = useState({ username: '', email: '', password: '', confirm: '' })
  const isRegister = mode === 'register'

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setMessage('')
    if (isRegister && values.password !== values.confirm) {
      setError('Konfirmasi password tidak cocok.')
      return
    }
    setPending(true)
    try {
      if (isRegister) {
        await register({ username: values.username.trim(), email: values.email.trim(), password: values.password })
        location.hash = '#login?registered=1'
      } else {
        await login(values.username, values.password)
        location.hash = '#dashboard'
      }
    } catch (cause) {
      setError((cause as Error).message || 'Permintaan gagal. Silakan coba lagi.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <section className="w-full max-w-md rounded-xl bg-surface p-6 shadow-xl ring-1 ring-line sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="/logo.svg" alt="" className="size-10" />
          <div><h1 className="text-xl font-bold">{isRegister ? 'Buat akun' : 'Masuk'}</h1><p className="text-sm text-muted">Promosi Discord</p></div>
        </div>
        {message && <Banner kind="success">{message}</Banner>}
        {(error || sessionError) && <Banner kind="error">{error || sessionError}</Banner>}
        <form className="space-y-4" onSubmit={(event) => { void submit(event) }}>
          {isRegister ? (
            <>
              <Field label="Username"><input className={inp} autoComplete="username" minLength={3} maxLength={100} required value={values.username} onChange={(e) => setValues({ ...values, username: e.target.value })} /></Field>
              <Field label="Email"><input className={inp} type="email" autoComplete="email" maxLength={320} required value={values.email} onChange={(e) => setValues({ ...values, email: e.target.value })} /></Field>
              <Field label="Password"><input className={inp} type="password" autoComplete="new-password" minLength={8} maxLength={256} required value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} /></Field>
              <Field label="Konfirmasi password"><input className={inp} type="password" autoComplete="new-password" minLength={8} maxLength={256} required value={values.confirm} onChange={(e) => setValues({ ...values, confirm: e.target.value })} /></Field>
            </>
          ) : (
            <>
              <Field label="Username atau email"><input className={inp} autoComplete="username" maxLength={320} required value={values.username} onChange={(e) => setValues({ ...values, username: e.target.value })} /></Field>
              <Field label="Password"><input className={inp} type="password" autoComplete="current-password" maxLength={256} required value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} /></Field>
            </>
          )}
          <Btn type="submit" disabled={pending} className="w-full">{pending ? 'Memproses…' : isRegister ? 'Daftar' : 'Masuk'}</Btn>
        </form>
        <p className="mt-5 text-center text-sm text-muted">
          {isRegister ? 'Sudah punya akun? ' : 'Belum punya akun? '}
          <a className="font-semibold text-link hover:underline focus-visible:outline-2 focus-visible:outline-link" href={isRegister ? '#login' : '#register'}>{isRegister ? 'Masuk' : 'Daftar'}</a>
        </p>
      </section>
    </main>
  )
}

export function SessionRecovery() {
  const { error } = useAuth()
  const [retrying, setRetrying] = useState(false)
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <section className="w-full max-w-lg rounded-xl bg-surface p-6 ring-1 ring-line">
        <h1 className="mb-4 text-xl font-bold">Sesi belum dapat diverifikasi</h1>
        <Banner kind="error">{error}</Banner>
        <div className="flex flex-wrap gap-2">
          <Btn disabled={retrying} onClick={() => { setRetrying(true); location.reload() }}>{retrying ? 'Memuat…' : 'Coba lagi'}</Btn>
          <Btn variant="ghost" onClick={() => { clearAccessToken(); location.hash = '#login'; location.reload() }}>Kembali ke login</Btn>
        </div>
      </section>
    </main>
  )
}

export function AccessDenied() {
  return (
    <section className="rounded-lg bg-surface p-6 ring-1 ring-line">
      <h1 className="text-xl font-bold">Akses ditolak</h1>
      <p className="mt-2 text-sm text-muted">Halaman ini hanya tersedia untuk administrator. Hak akses tetap divalidasi oleh backend.</p>
      <a href="#dashboard" className="mt-4 inline-block text-link hover:underline">Kembali ke dashboard</a>
    </section>
  )
}
