import webpush from "web-push"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

export interface PushPayload {
  title: string
  body: string
  url: string
  tag?: string
}

export interface StoredPushSubscription {
  id: string
  endpoint: string
  p256dh: string
  auth: string
  user_id: string | null
}

let vapidConfigured = false

function configureVapid() {
  if (vapidConfigured) return
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || "mailto:kurator@kaleidorium.com"
  if (!publicKey || !privateKey) {
    throw new Error("Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY")
  }
  webpush.setVapidDetails(subject, publicKey, privateKey)
  vapidConfigured = true
}

export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error("Missing Supabase env")
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } })
}

/** Returns "expired" when the browser has dropped the subscription and the row should be deleted. */
export async function sendPush(
  subscription: StoredPushSubscription,
  payload: PushPayload
): Promise<"sent" | "expired" | "failed"> {
  configureVapid()
  try {
    await webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 12 }
    )
    return "sent"
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode
    if (statusCode === 404 || statusCode === 410) return "expired"
    console.error("[push] send failed", statusCode, (error as Error).message)
    return "failed"
  }
}
