import axios, { type AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import type {
  AdminUser, AuthProfile, AuthenticatedUser, Channel, ChannelInput, Chat, ChatContact,
  Envelope, FeatureCreate, FeatureRecord, ListenerStatus, LogUpdate, Msg, PlanCreate,
  PlanFeatureValue, PlanRecord, PlanUpdate, Profile, ProfileInput, PromoLog, RoomId,
  SendResult, UserSubscription,
} from './types'

const accessTokenKey = 'promo-dashboard.access-token'
const configuredApiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
export const apiBaseUrl = (() => {
  if (!configuredApiBase) return ''
  const base = new URL(configuredApiBase)
  if (typeof window !== 'undefined' && window.location.protocol === 'https:' && base.protocol === 'http:') base.protocol = 'https:'
  return base.toString().replace(/\/+$/, '')
})()

export function getAccessToken() {
  return typeof window === 'undefined' ? null : window.sessionStorage.getItem(accessTokenKey)
}

export function setAccessToken(token: string) {
  window.sessionStorage.setItem(accessTokenKey, token)
}

export function clearAccessToken() {
  if (typeof window !== 'undefined') window.sessionStorage.removeItem(accessTokenKey)
}

let unauthorizedHandler: (() => void) | undefined
export function setUnauthorizedHandler(handler?: () => void) {
  unauthorizedHandler = handler
}

export function promotionWebSocketUrl(path: string) {
  const base = apiBaseUrl || window.location.origin
  const url = new URL(path, `${base}/`)
  url.protocol = new URL(base).protocol === 'https:' ? 'wss:' : 'ws:'
  const token = getAccessToken()
  if (token) url.searchParams.set('token', token)
  return url.toString()
}

export function chatWebSocketUrl(profileId: number) {
  return promotionWebSocketUrl(`/api/v1/chats/ws/${profileId}`)
}

const http = axios.create({ baseURL: `${apiBaseUrl}/api/v1`, timeout: 20_000 })
export function attachBearerToken(config: InternalAxiosRequestConfig) {
  const token = getAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
}
function expireSession() {
  if (!getAccessToken()) return
  clearAccessToken()
  unauthorizedHandler?.()
}
export function handleUnauthorizedResponse(error: AxiosError) {
  if (error.response?.status === 401) expireSession()
  return Promise.reject(error)
}
export function handleWebSocketClose(code: number) {
  if (code === 4401) expireSession()
}
http.interceptors.request.use(attachBearerToken)
http.interceptors.response.use(
  (response) => response,
  handleUnauthorizedResponse,
)

export class ApiError extends Error {
  constructor(message: string, public kind: 'error' | 'cancelled' | 'http' | 'network') { super(message) }
}

function httpError(error: unknown) {
  const ax = error as AxiosError<any>
  if (!ax.response) return new ApiError(
    ax.code === 'ECONNABORTED'
      ? 'Waktu permintaan habis. Periksa koneksi lalu coba lagi.'
      : 'Tidak dapat terhubung ke backend. Periksa alamat API dan pengaturan CORS/proxy.',
    'network',
  )
  const data = ax.response.data
  const message = Array.isArray(data?.detail)
    ? data.detail.map((item: any) => `${(item.loc ?? []).slice(1).join('.')}: ${item.msg}`).join('; ')
    : data?.message ?? data?.detail
  const prefix = ax.response.status === 403 ? 'Akses ditolak: ' : ''
  return new ApiError(
    `${prefix}${typeof message === 'string' && message ? message : `Permintaan gagal (HTTP ${ax.response.status}).`}`,
    'http',
  )
}

/** Memeriksa HTTP status DAN envelope: HTTP 200 dengan status "error"/"cancelled" bukan sukses. */
async function call<T>(req: Promise<AxiosResponse<Envelope<T>>>, opts: { allowCancelled?: boolean } = {}): Promise<Envelope<T>> {
  try {
    const { data } = await req
    if (data.status === 'error') throw new ApiError(data.message || 'Operasi gagal.', 'error')
    if (data.status === 'cancelled' && !opts.allowCancelled) throw new ApiError(data.message || 'Operasi dibatalkan.', 'cancelled')
    return data
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw httpError(e)
  }
}

async function raw<T>(req: Promise<AxiosResponse<T>>): Promise<T> {
  try {
    return (await req).data
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw httpError(error)
  }
}

const text = { headers: { 'Content-Type': 'text/plain' } }

export const authApi = {
  register: (body: { username: string; email: string; password: string }) =>
    raw<AuthenticatedUser>(http.post('/auth/register', body)),
  login: (body: { username_or_email: string; password: string }) =>
    raw<{ access_token: string; token_type: string; expires_in: number }>(http.post('/auth/login', body)),
  me: () => raw<AuthProfile>(http.get('/auth/me')),
}

export const adminApi = {
  features: () => raw<FeatureRecord[]>(http.get('/admin/features')),
  createFeature: (body: FeatureCreate) => raw<FeatureRecord>(http.post('/admin/features', body)),
  plans: () => raw<PlanRecord[]>(http.get('/admin/plans')),
  createPlan: (body: PlanCreate) => raw<PlanRecord>(http.post('/admin/plans', body)),
  updatePlan: (id: number, body: PlanUpdate) => raw<PlanRecord>(http.put(`/admin/plans/${id}`, body)),
  deletePlan: (id: number) => raw<{ status: 'deactivated' | 'deleted'; plan_id: number }>(http.delete(`/admin/plans/${id}`)),
  setPlanFeatures: (id: number, features: PlanFeatureValue[]) =>
    raw<PlanRecord>(http.put(`/admin/plans/${id}/features`, { features })),
  users: () => raw<AdminUser[]>(http.get('/admin/users')),
  assignSubscription: (id: number, body: { plan_id: number; starts_at?: string; extend_days?: number }) =>
    raw<UserSubscription>(http.post(`/admin/users/${id}/subscription`, body)),
}

export const channelsApi = {
  list: () => call<Channel[]>(http.get('/channels')).then((r) => r.data ?? []),
  get: (id: number) => call<Channel>(http.get(`/channels/${id}`)).then((r) => r.data),
  create: (b: ChannelInput) => call<unknown>(http.post('/channels/add-channel', b)),
  update: (id: number, b: Partial<ChannelInput>) => call<Channel>(http.put(`/channels/${id}`, b)),
  remove: (id: number) => call<null>(http.delete(`/channels/${id}`)),
}

export const messagesApi = {
  list: () => call<Msg[]>(http.get('/messages')).then((r) => r.data ?? []),
  get: (id: number) => call<Msg>(http.get(`/messages/${id}`)).then((r) => r.data),
  // Body text/plain, world di query string — bukan JSON.
  create: (world: string, body: string) => call<Msg>(http.post('/messages/add-message', body, { params: { world }, ...text })),
  update: (id: number, world: string, body: string) => call<Msg>(http.put(`/messages/${id}`, body, { params: { world }, ...text })),
  remove: (id: number) => call<null>(http.delete(`/messages/${id}`)),
}

export const profilesApi = {
  list: () => call<Profile[]>(http.get('/profiles')).then((r) => r.data ?? []),
  get: (id: number) => call<Profile>(http.get(`/profiles/${id}`)).then((r) => r.data),
  create: (b: ProfileInput) => call<Profile>(http.post('/profiles', b)),
  update: (id: number, b: Partial<ProfileInput>) => call<Profile>(http.put(`/profiles/${id}`, b)),
  remove: (id: number) => call<null>(http.delete(`/profiles/${id}`)),
  // Menunggu pengguna login di browser backend; bisa lama.
  login: (id: number) => call<{ id: number; name: string }>(http.post(`/profiles/${id}/login`, null, { timeout: 600_000 })),
  startListener: (id: number) => call<{ id: number; listener_status: ListenerStatus }>(http.post(`/profiles/${id}/listener/start`)),
  stopListener: (id: number) => call<{ id: number; listener_status: ListenerStatus }>(http.post(`/profiles/${id}/listener/stop`)),
}

export const chatsApi = {
  list: (signal?: AbortSignal) => call<Chat[] | null>(http.get('/chats', { signal })).then((r) => r.data ?? []),
  contacts: (profileId: number, signal?: AbortSignal) =>
    call<ChatContact[] | null>(http.get(`/chats/profiles/${profileId}/contacts`, { signal })).then((r) => r.data ?? []),
  conversation: (profileId: number, roomId: RoomId, signal?: AbortSignal) =>
    call<Chat[] | null>(http.get(`/chats/profiles/${profileId}/conversation`, { params: { room_id: roomId }, signal })).then((r) => r.data ?? []),
  reply: (chatId: number, reply: string, specifiedReply: boolean) =>
    call<Chat | { message: Chat }>(http.post(`/chats/${chatId}/reply`, { reply, specified_reply: specifiedReply })).then((r) => {
      const message = 'message' in r.data ? r.data.message : r.data
      if (!message || !Number.isSafeInteger(message.id)) throw new ApiError('Backend tidak mengembalikan pesan balasan yang valid.', 'error')
      return message
    }),
}

export const promotionApi = {
  send: (b: { message_id: number; channel_id: number; profile_id?: number }) =>
    call<SendResult>(http.post('/promotion/send-message', b), { allowCancelled: true }),
  logs: () => call<PromoLog[]>(http.get('/promotion/logs')).then((r) => r.data ?? []),
  log: (id: number) => call<PromoLog>(http.get(`/promotion/logs/${id}`)).then((r) => r.data),
  updateLog: (id: number, params: LogUpdate) => call<PromoLog>(http.put(`/promotion/logs/${id}`, null, { params })),
}
