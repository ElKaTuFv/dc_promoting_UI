import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { AuthProvider, AuthScreen, SubscriptionOverview, useFeature } from './Auth'
import type { AuthProfile } from './types'

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  me: vi.fn(),
  getToken: vi.fn(),
  setToken: vi.fn(),
  clearToken: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}))

vi.mock('./api', () => ({
  authApi: { login: mocks.login, register: mocks.register, me: mocks.me },
  getAccessToken: mocks.getToken,
  setAccessToken: mocks.setToken,
  clearAccessToken: mocks.clearToken,
  setUnauthorizedHandler: mocks.setUnauthorizedHandler,
}))
vi.mock('./ChatRealtime', () => ({
  ChatRealtimeProvider: ({ children }: { children: React.ReactNode }) => children,
  useChatRealtime: () => ({ hasAnyUnread: false }),
}))
vi.mock('./PromotionRealtime', () => ({ default: () => null }))
vi.mock('./emojiMap', () => ({ loadDiscordEmojis: vi.fn() }))
vi.mock('./pages/Dashboard', () => ({ default: () => 'Dashboard route' }))
vi.mock('./pages/Channels', () => ({ default: () => null }))
vi.mock('./pages/Messages', () => ({ default: () => null }))
vi.mock('./pages/Profiles', () => ({ default: () => null }))
vi.mock('./pages/Send', () => ({ default: () => null }))
vi.mock('./pages/Logs', () => ({ default: () => null }))
vi.mock('./pages/Chats', () => ({ default: () => null }))
vi.mock('./pages/Admin', () => ({ default: () => 'Admin page content' }))

const userProfile = (role = 'user'): AuthProfile => ({
  user: { id: 5, username: 'test-user', email: 'test@example.test', role, is_active: true },
  subscription: {
    id: 10, status: 'active', starts_at: '2026-01-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z',
    plan: { id: 2, name: 'Dynamic plan', description: null, price: '12.50', duration_days: 365 },
  },
  features: ['flag_available'],
  feature_entitlements: { flag_available: 'true', quota_custom_key: '3', disabled_flag: 'false' },
})

function provider(children: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={queryClient}><AuthProvider>{children}</AuthProvider></QueryClientProvider>
}

function FeatureProbe() {
  const flag = useFeature('flag_available')
  const quota = useFeature('quota_custom_key')
  const absent = useFeature('missing_dynamic_key')
  return <div>
    <span>{`flag:${flag.enabled}`}</span><span>{`quota:${quota.limit}`}</span><span>{`absent:${absent.enabled}`}</span>
    <SubscriptionOverview />
  </div>
}

beforeEach(() => {
  vi.clearAllMocks()
  location.hash = ''
  mocks.getToken.mockReturnValue(null)
  mocks.login.mockResolvedValue({ access_token: 'tab-session-token', token_type: 'bearer', expires_in: 3600 })
  mocks.register.mockResolvedValue({ id: 5, username: 'test-user', email: 'test@example.test', role: 'user', is_active: true })
  mocks.me.mockResolvedValue(userProfile())
})
afterEach(() => {
  cleanup()
  location.hash = ''
})

describe('authentication and access control', () => {
  it('logs in with username_or_email and fetches /me before opening the app', async () => {
    location.hash = '#login'
    render(provider(<AuthScreen mode="login" />))
    fireEvent.change(screen.getByLabelText('Username atau email'), { target: { value: 'test@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }))
    await waitFor(() => expect(location.hash).toBe('#dashboard'))
    expect(mocks.login).toHaveBeenCalledWith({ username_or_email: 'test@example.test', password: 'password123' })
    expect(mocks.setToken).toHaveBeenCalledWith('tab-session-token')
    expect(mocks.me).toHaveBeenCalledOnce()
  })

  it('registers without expecting a token and redirects to login', async () => {
    location.hash = '#register'
    render(provider(<AuthScreen mode="register" />))
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'test-user' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.test' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.change(screen.getByLabelText('Konfirmasi password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }))
    await waitFor(() => expect(location.hash).toBe('#login?registered=1'))
    expect(mocks.register).toHaveBeenCalledWith({ username: 'test-user', email: 'test@example.test', password: 'password123' })
    expect(mocks.login).not.toHaveBeenCalled()
    expect(mocks.setToken).not.toHaveBeenCalled()
  })

  it('protects application routes when no session exists', async () => {
    location.hash = '#dashboard'
    render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Masuk' })).toBeTruthy()
    expect(screen.queryByText('Dashboard route')).toBeNull()
  })

  it('clears the app session and returns to login after an unauthorized response', async () => {
    location.hash = '#dashboard'
    mocks.getToken.mockReturnValue('expired-session')
    render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>)
    expect(await screen.findByText('test-user')).toBeTruthy()
    const calls = mocks.setUnauthorizedHandler.mock.calls as unknown as Array<[(() => void) | undefined]>
    const handler = calls.map(([callback]) => callback).find((callback) => typeof callback === 'function')
    expect(handler).toBeTypeOf('function')
    act(() => handler?.())
    expect(await screen.findByRole('heading', { name: 'Masuk' })).toBeTruthy()
    expect(location.hash).toBe('#login')
  })

  it('shows admin navigation only to admin users and denies direct access for ordinary users', async () => {
    location.hash = '#admin'
    mocks.getToken.mockReturnValue('valid-session')
    mocks.me.mockResolvedValue(userProfile())
    const regular = render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Akses ditolak' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Administrasi/ })).toBeNull()
    regular.unmount()

    location.hash = '#admin'
    mocks.me.mockResolvedValue(userProfile('admin'))
    render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>)
    expect(await screen.findByText('Admin page content')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Administrasi/ })).toBeTruthy()
  })

  it('renders dynamic entitlement keys, values, subscription dates, and parsed feature limits', async () => {
    mocks.getToken.mockReturnValue('valid-session')
    render(provider(<FeatureProbe />))
    expect(await screen.findByText('flag:true')).toBeTruthy()
    expect(screen.getByText('quota:3')).toBeTruthy()
    expect(screen.getByText('absent:false')).toBeTruthy()
    expect(screen.getByText(/Dynamic plan/)).toBeTruthy()
    expect(screen.getByLabelText('Subscription dan feature entitlements').textContent).toContain('kuota/nilai 3')
  })
})
