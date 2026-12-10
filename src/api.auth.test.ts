import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  remove: vi.fn(),
  requestUse: vi.fn(),
  responseUse: vi.fn(),
}))

vi.mock('axios', () => ({
  default: {
    create: () => ({
      get: mocks.get,
      post: mocks.post,
      put: mocks.put,
      delete: mocks.remove,
      interceptors: {
        request: { use: mocks.requestUse },
        response: { use: mocks.responseUse },
      },
    }),
  },
}))

import { adminApi, attachBearerToken, authApi, getAccessToken, handleUnauthorizedResponse, handleWebSocketClose, promotionWebSocketUrl, setAccessToken, setUnauthorizedHandler } from './api'
import type { AxiosError, InternalAxiosRequestConfig } from 'axios'

describe('authenticated API client', () => {
  beforeEach(() => {
    sessionStorage.removeItem('promo-dashboard.access-token')
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.put.mockReset()
    mocks.remove.mockReset()
  })

  it('uses the FastAPI login and registration request shapes without treating registration as a login', async () => {
    mocks.post.mockResolvedValueOnce({ data: { id: 8, username: 'name', email: 'name@example.test', role: 'user', is_active: true } })
    mocks.post.mockResolvedValueOnce({ data: { access_token: 'fresh-token', token_type: 'bearer', expires_in: 3600 } })
    await authApi.register({ username: 'name', email: 'name@example.test', password: 'secure-password' })
    await authApi.login({ username_or_email: 'name@example.test', password: 'secure-password' })
    expect(mocks.post).toHaveBeenNthCalledWith(1, '/auth/register', { username: 'name', email: 'name@example.test', password: 'secure-password' })
    expect(mocks.post).toHaveBeenNthCalledWith(2, '/auth/login', { username_or_email: 'name@example.test', password: 'secure-password' })
    expect(getAccessToken()).toBeNull()
  })

  it('adds Bearer auth to REST and the backend-supported token query to WebSockets', () => {
    setAccessToken('tab-token')
    const config = attachBearerToken({ headers: {} } as InternalAxiosRequestConfig)
    expect(config.headers.Authorization).toBe('Bearer tab-token')
    const websocket = new URL(promotionWebSocketUrl('/api/v1/promotion/ws/scheduling'))
    expect(websocket.searchParams.get('token')).toBe('tab-token')
    expect(websocket.pathname).toBe('/api/v1/promotion/ws/scheduling')
  })

  it('clears invalid sessions on 401 but preserves them on 403', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    setAccessToken('still-valid-forbidden')
    await expect(handleUnauthorizedResponse({ response: { status: 403 } } as AxiosError)).rejects.toMatchObject({ response: { status: 403 } })
    expect(getAccessToken()).toBe('still-valid-forbidden')
    expect(onUnauthorized).not.toHaveBeenCalled()

    await expect(handleUnauthorizedResponse({ response: { status: 401 } } as AxiosError)).rejects.toMatchObject({ response: { status: 401 } })
    expect(getAccessToken()).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledOnce()

    setAccessToken('expired-ws-session')
    handleWebSocketClose(4401)
    expect(getAccessToken()).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledTimes(2)
    handleWebSocketClose(4403)
    expect(onUnauthorized).toHaveBeenCalledTimes(2)
    setUnauthorizedHandler(undefined)
  })

  it('uses exact admin paths and reports API 403 details as an access error', async () => {
    mocks.put.mockResolvedValue({ data: { id: 4, name: 'Plan', features: {} } })
    await adminApi.setPlanFeatures(4, [{ feature_key: 'dynamic_key', value: 'true' }])
    expect(mocks.put).toHaveBeenCalledWith('/admin/plans/4/features', { features: [{ feature_key: 'dynamic_key', value: 'true' }] })

    mocks.get.mockRejectedValue({ response: { status: 403, data: { detail: 'Administrator role required' } } })
    await expect(adminApi.users()).rejects.toMatchObject({ message: 'Akses ditolak: Administrator role required' })
  })
})
