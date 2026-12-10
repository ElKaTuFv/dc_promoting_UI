export type Envelope<T> = { status: 'success' | 'error' | 'cancelled'; message: string; data: T }
export interface AuthenticatedUser {
  id: number
  username: string
  email: string
  role: string
  is_active: boolean
}
export interface AuthProfile {
  user: AuthenticatedUser
  subscription: {
    id: number
    status: string
    starts_at: string
    expires_at: string
    plan: { id: number; name: string; description: string | null; price: string | number; duration_days: number } | null
  } | null
  features: string[]
  feature_entitlements: Record<string, string>
}
export interface FeatureRecord {
  id: number
  feature_key: string
  name: string
  value_type: 'boolean' | 'integer'
  description: string | null
}
export interface FeatureCreate {
  feature_key: string
  name: string
  value_type: 'boolean' | 'integer'
  description?: string | null
}
export interface PlanFeatureValue {
  feature_key: string
  value: string
}
export interface PlanRecord {
  id: number
  name: string
  description: string | null
  price: string | number
  duration_days: number
  is_active: boolean
  created_at: string
  features: Record<string, string>
}
export interface PlanCreate {
  name: string
  description: string | null
  price: number
  duration_days: number
  is_active: boolean
}
export type PlanUpdate = Partial<PlanCreate>
export interface UserSubscription {
  id: number
  user_id: number
  plan_id: number
  status: string
  starts_at: string
  expires_at: string
}
export interface AdminUser extends AuthenticatedUser {
  created_at: string
  subscription: {
    status: string
    plan_id: number | null
    plan_name: string | null
    starts_at: string | null
    expires_at: string | null
  } | null
}
export type RoomId = string
export type ChatStatus = 'read' | 'unread' | 'queued' | 'processing' | 'sent' | 'failed' | null
export interface Chat {
  id: number
  profile_id: number | null
  room_id: string | null
  global_name: string
  username: string
  is_me: boolean
  content: string | null
  status: ChatStatus | null
  timestamp: string | null
  created_at: string
  updated_at: string | null
}
export interface ChatContact {
  global_name: string
  username: string
  room_id: string | null
  last_chat: Chat
}
export interface ChatConnectedEvent {
  type: 'chat.connected'
  profile_id: number
}
export interface ChatMessageCreatedEvent {
  type: 'chat.message.created'
  profile_id?: number
  data: Chat
}
export interface ChatMessageUpdatedEvent {
  type: 'chat.message.updated'
  profile_id?: number
  data: Chat
}
export interface ApiResponse<T> {
  status: 'success' | 'error'
  message: string
  data: T | null
}
export type Channel = { id: number; name: string; description: string; minutes_interval: number; url: string; channel_level: number; created_at: string; updated_at: string | null }
export type ChannelInput = { name: string; description: string; minutes_interval: number; channel_url: string; channel_level: number }
export type Msg = { id: number; message: string; world: string; created_at: string; updated_at: string | null }
export type ListenerStatus = 'running' | 'stopped'
export type Profile = { id: number; name: string; level: number; listener_status: ListenerStatus; active_at: string | null; nonactive_at: string | null; created_at: string; updated_at: string | null }
export type ProfileInput = { name: string; level: number; active_at?: string | null; nonactive_at?: string | null }
export type PromoLog = { id: number; message_id: number; channel_id: number; profile_id: number | null; timestamp: string; next_run: string | null; status: string; created_at: string; updated_at: string }
export type SendResult = { log_id: number; status: 'queued'; websocket_path: string }
export type PromotionCompletion = {
  type: 'promotion.completed'
  log_id: number
  source: 'manual' | 'scheduled' | string
  status: 'success' | 'error' | 'cancelled' | string
  message: string
  data: unknown
}
export type LogUpdate = { status_update?: string; clear_schedule?: boolean; disable?: boolean }
