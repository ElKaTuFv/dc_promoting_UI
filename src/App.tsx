import { useEffect, useState } from 'react'
import { Toaster } from './ui'
import { AccessDenied, AuthProvider, AuthScreen, SessionRecovery, useAuth } from './Auth'
import Dashboard from './pages/Dashboard'
import Channels from './pages/Channels'
import Messages from './pages/Messages'
import Profiles from './pages/Profiles'
import Send from './pages/Send'
import Logs from './pages/Logs'
import Chats from './pages/Chats'
import Admin from './pages/Admin'
import PromotionRealtime from './PromotionRealtime'
import { loadDiscordEmojis } from './emojiMap'
import { ChatRealtimeProvider, useChatRealtime } from './ChatRealtime'

const pages = {
  dashboard: ['Dashboard', Dashboard], send: ['Kirim promosi', Send], logs: ['Log pengiriman', Logs],
  channels: ['Channel', Channels], messages: ['Pesan', Messages], profiles: ['Profil Discord', Profiles], chats: ['Chat', Chats], admin: ['Administrasi', Admin],
} as const
type Key = keyof typeof pages
const groups: [string, Key[]][] = [['Operasional', ['dashboard', 'send', 'logs']], ['Data', ['channels', 'messages', 'profiles', 'chats']], ['Administrasi', ['admin']]]
const read = (): Key => (location.hash.slice(1) in pages ? (location.hash.slice(1) as Key) : 'dashboard')

function AppShell() {
  const { hasAnyUnread } = useChatRealtime()
  const { profile, logout } = useAuth()
  const [k, setK] = useState<Key>(read)
  useEffect(() => {
    const h = () => setK(read())
    addEventListener('hashchange', h)
    return () => removeEventListener('hashchange', h)
  }, [])
  useEffect(() => {
    if (profile?.user.role === 'admin' || profile?.feature_entitlements.custom_emoji_parser === 'true') void loadDiscordEmojis()
  }, [profile?.user.role, profile?.feature_entitlements.custom_emoji_parser])
  const Page = pages[k][1]
  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-ink md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0">
        <div className="flex items-center gap-2.5 px-4 py-3 shadow-[0_1px_0_rgba(0,0,0,.3)] md:h-14">
          <img src="/logo.svg" alt="" className="size-9" />
          <span className="font-bold text-white">Promosi Discord</span>
        </div>
        <nav aria-label="Navigasi utama" className="flex gap-3 overflow-x-auto px-2 pb-2 md:block md:space-y-5 md:p-3">
          {groups.filter(([, ids]) => profile?.user.role === 'admin' || !ids.includes('admin')).map(([g, ids]) => (
            <div key={g} className="flex gap-1 md:block md:space-y-0.5">
              <div className="hidden px-2 pb-1 text-xs font-semibold text-muted md:block">{g}</div>
              {ids.map((id) => (
                <a key={id} href={`#${id}`} aria-current={id === k ? 'page' : undefined}
                  className={`flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-link ${id === k ? 'bg-raised font-semibold text-white' : 'text-muted hover:bg-raised/60 hover:text-body'}`}>
                  <span aria-hidden className="text-lg leading-none opacity-60">#</span>{pages[id][0]}
                  {id === 'chats' && hasAnyUnread && <span role="img" aria-label="Pesan belum dibaca" className="ml-auto size-2 rounded-full bg-red-500" />}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-6xl p-4 md:p-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface px-4 py-3 ring-1 ring-line">
          <div className="text-sm"><span className="font-semibold text-white">{profile?.user.username}</span><span className="ml-2 text-muted">{profile?.user.role}</span>
            {profile?.subscription?.plan && <span className="ml-3 text-muted">{profile.subscription.plan.name} · {profile.subscription.status} · berlaku sampai {new Date(profile.subscription.expires_at).toLocaleDateString('id-ID')}</span>}
          </div>
          <button type="button" className="rounded px-3 py-1.5 text-sm text-soft hover:bg-raised focus-visible:outline-2 focus-visible:outline-link" onClick={logout}>Keluar</button>
        </div>
        <PromotionRealtime />
        {k === 'admin' && profile?.user.role !== 'admin' ? <AccessDenied /> : <Page />}
      </main>
      <Toaster />
    </div>
  )
}

export default function App() {
  return <AuthProvider><Application /></AuthProvider>
}

function Application() {
  const { status, profile } = useAuth()
  const [hash, setHash] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const changed = () => setHash(location.hash.slice(1))
    addEventListener('hashchange', changed)
    return () => removeEventListener('hashchange', changed)
  }, [])
  if (status === 'loading') return <main className="grid min-h-screen place-items-center text-soft" aria-busy="true">Memeriksa sesi…</main>
  if (status === 'error') return <SessionRecovery />
  if (status === 'anonymous') return <AuthScreen mode={hash === 'register' ? 'register' : 'login'} />
  const realtimeEnabled = profile?.user.role === 'admin' || profile?.feature_entitlements.ws_realtime_listener === 'true'
  return <ChatRealtimeProvider enabled={realtimeEnabled}><AppShell /></ChatRealtimeProvider>
}
