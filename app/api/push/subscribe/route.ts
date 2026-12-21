import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/push"

export const dynamic = "force-dynamic"

interface SubscriptionBody {
  subscription?: {
    endpoint?: string
    keys?: { p256dh?: string; auth?: string }
  }
}

function isValidEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false
  try {
    return new URL(endpoint).protocol === "https:"
  } catch {
    return false
  }
}

/** Links the subscription to the signed-in user when a valid Supabase access token is sent. */
async function resolveUserId(request: Request, admin: ReturnType<typeof createAdminClient>) {
  const header = request.headers.get("authorization")
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null
  if (!token) return null
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return null
  return data.user.id
}

export async function POST(request: Request) {
  let body: SubscriptionBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const endpoint = body.subscription?.endpoint
  const p256dh = body.subscription?.keys?.p256dh
  const auth = body.subscription?.keys?.auth
  if (!isValidEndpoint(endpoint) || typeof p256dh !== "string" || typeof auth !== "string") {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 })
  }

  try {
    const admin = createAdminClient()
    const userId = await resolveUserId(request, admin)
    const { error } = await admin.from("push_subscriptions").upsert(
      {
        endpoint,
        p256dh,
        auth,
        user_id: userId,
        user_agent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
      },
      { onConflict: "endpoint" }
    )
    if (error) throw error
    return NextResponse.json({ ok: true, linkedToAccount: Boolean(userId) })
  } catch (error) {
    console.error("[push/subscribe]", (error as { message?: string })?.message ?? error)
    return NextResponse.json({ error: "Could not save subscription" }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  let body: SubscriptionBody
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const endpoint = body.subscription?.endpoint
  if (!isValidEndpoint(endpoint)) {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 })
  }

  try {
    const admin = createAdminClient()
    const { error } = await admin.from("push_subscriptions").delete().eq("endpoint", endpoint)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("[push/unsubscribe]", (error as { message?: string })?.message ?? error)
    return NextResponse.json({ error: "Could not remove subscription" }, { status: 500 })
  }
}
