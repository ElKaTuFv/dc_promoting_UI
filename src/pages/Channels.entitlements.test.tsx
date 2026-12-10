import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from '../Auth'
import Channels from './Channels'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  me: vi.fn(),
}))

vi.mock('../api', () => ({
  channelsApi: { list: mocks.list, create: mocks.create, update: vi.fn(), remove: vi.fn() },
  authApi: { me: mocks.me },
  getAccessToken: () => 'session-token',
  setAccessToken: vi.fn(),
  clearAccessToken: vi.fn(),
  setUnauthorizedHandler: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue([{
    id: 1, name: 'Existing channel', description: '', minutes_interval: 120,
    url: 'https://discord.com/channels/1/2', channel_level: 0,
    created_at: '2026-01-01T00:00:00Z', updated_at: null,
  }])
  mocks.me.mockResolvedValue({
    user: { id: 3, username: 'subscriber', email: 'subscriber@example.test', role: 'user', is_active: true },
    subscription: null,
    features: [],
    feature_entitlements: { max_target_channels: '1' },
  })
})

describe('channel quota entitlement', () => {
  it('disables channel creation and explains the dynamically returned quota when reached', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><AuthProvider><Channels /></AuthProvider></QueryClientProvider>)
    const createButton = await screen.findByRole<HTMLButtonElement>('button', { name: 'Tambah channel' })
    await waitFor(() => expect(createButton.disabled).toBe(true))
    expect(screen.getByText('Kuota 1 channel telah tercapai.')).toBeTruthy()
    expect(screen.getByText('Existing channel')).toBeTruthy()
    expect(mocks.create).not.toHaveBeenCalled()
  })
})
