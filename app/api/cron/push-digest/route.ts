import { NextResponse } from "next/server"
import {
  createAdminClient,
  sendPush,
  type PushPayload,
  type StoredPushSubscription,
} from "@/lib/push"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const LOOKBACK_HOURS = 24
const MIN_HOURS_BETWEEN_SENDS = 20
const SEND_BATCH_SIZE = 20
const TRAINING_ARTIST_NAME = "training data"

interface NewArtwork {
  id: number | string
  artist: string | null
  genre: string | null
  style: string | null
  subject: string | null
  colour: string | null
}

interface CollectorPreferences {
  artists?: Record<string, number>
  genres?: Record<string, number>
  styles?: Record<string, number>
  subjects?: Record<string, number>
  colors?: Record<string, number>
  viewed_artworks?: string[]
}

function tasteScore(artwork: NewArtwork, prefs: CollectorPreferences): number {
  const pick = (map: Record<string, number> | undefined, key: string | null) =>
    key && map ? map[key] ?? 0 : 0
  return (
    pick(prefs.artists, artwork.artist) +
    pick(prefs.genres, artwork.genre) +
    pick(prefs.styles, artwork.style) +
    pick(prefs.subjects, artwork.subject) +
    pick(prefs.colors, artwork.colour)
  )
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`
}

function buildPayload(newCount: number, matches: NewArtwork[]): PushPayload {
  if (matches.length > 0) {
    return {
      title: `${plural(matches.length, "new artwork")} ${matches.length === 1 ? "matches" : "match"} your taste`,
      body: `${plural(newCount, "new artwork")} added to Kaleidorium today. Tap to see your top match.`,
      url: `/?artworkId=${encodeURIComponent(String(matches[0].id))}`,
      tag: "kaleidorium-daily",
    }
  }
  return {
    title: "New on Kaleidorium",
    body: `${plural(newCount, "new artwork")} added today. Tap to discover ${newCount === 1 ? "it" : "them"}.`,
    url: "/?view=discover",
    tag: "kaleidorium-daily",
  }
}

async function runDigest(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 500 })
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1"
  const admin = createAdminClient()
  const since = new Date(Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000).toISOString()

  const { data: artworkRows, error: artworkError } = await admin
    .from("Artwork")
    .select("id, artist, genre, style, subject, colour")
    .gte("created_at", since)
  if (artworkError) {
    console.error("[push-digest] artworks", artworkError)
    return NextResponse.json({ error: "Could not load artworks" }, { status: 500 })
  }

  const newArtworks = ((artworkRows ?? []) as NewArtwork[]).filter(
    (artwork) => (artwork.artist ?? "").trim().toLowerCase() !== TRAINING_ARTIST_NAME
  )
  if (newArtworks.length === 0) {
    return NextResponse.json({ ok: true, newArtworks: 0, sent: 0, skipped: "no new artworks" })
  }

  const sentCutoff = new Date(Date.now() - MIN_HOURS_BETWEEN_SENDS * 60 * 60 * 1000).toISOString()
  const { data: subscriptionRows, error: subscriptionError } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, user_id")
    .or(`last_sent_at.is.null,last_sent_at.lt.${sentCutoff}`)
  if (subscriptionError) {
    console.error("[push-digest] subscriptions", subscriptionError)
    return NextResponse.json({ error: "Could not load subscriptions" }, { status: 500 })
  }
  const subscriptions = (subscriptionRows ?? []) as StoredPushSubscription[]

  const userIds = [...new Set(subscriptions.map((s) => s.user_id).filter(Boolean))] as string[]
  const preferencesByUser = new Map<string, CollectorPreferences>()
  if (userIds.length > 0) {
    const { data: collectors, error: collectorError } = await admin
      .from("Collectors")
      .select("user_id, preferences")
      .in("user_id", userIds)
    if (collectorError) {
      console.error("[push-digest] collectors", collectorError)
    }
    for (const row of collectors ?? []) {
      if (row.preferences) preferencesByUser.set(row.user_id, row.preferences as CollectorPreferences)
    }
  }

  const matchesFor = (userId: string | null): NewArtwork[] => {
    const prefs = userId ? preferencesByUser.get(userId) : undefined
    if (!prefs) return []
    const viewed = new Set((prefs.viewed_artworks ?? []).map(String))
    return newArtworks
      .filter((artwork) => !viewed.has(String(artwork.id)))
      .map((artwork) => ({ artwork, score: tasteScore(artwork, prefs) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .map(({ artwork }) => artwork)
  }

  const plan = subscriptions.map((subscription) => ({
    subscription,
    payload: buildPayload(newArtworks.length, matchesFor(subscription.user_id)),
  }))

  if (dryRun) {
    return NextResponse.json({
      ok: true,
      dryRun: true,
      newArtworks: newArtworks.length,
      subscriptions: plan.length,
      withTasteMatches: plan.filter((p) => p.payload.url.startsWith("/?artworkId=")).length,
      sample: plan.slice(0, 3).map((p) => p.payload),
    })
  }

  let sent = 0
  let failed = 0
  const expiredIds: string[] = []
  const sentIds: string[] = []

  for (let i = 0; i < plan.length; i += SEND_BATCH_SIZE) {
    const batch = plan.slice(i, i + SEND_BATCH_SIZE)
    const results = await Promise.all(
      batch.map(({ subscription, payload }) => sendPush(subscription, payload))
    )
    results.forEach((result, index) => {
      const id = batch[index].subscription.id
      if (result === "sent") {
        sent++
        sentIds.push(id)
      } else if (result === "expired") {
        expiredIds.push(id)
      } else {
        failed++
      }
    })
  }

  if (sentIds.length > 0) {
    await admin
      .from("push_subscriptions")
      .update({ last_sent_at: new Date().toISOString() })
      .in("id", sentIds)
  }
  if (expiredIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", expiredIds)
  }

  return NextResponse.json({
    ok: true,
    newArtworks: newArtworks.length,
    sent,
    failed,
    removedExpired: expiredIds.length,
  })
}

/** Vercel Cron invokes GET; manual runs may use POST. Add ?dryRun=1 to preview without sending. */
export async function GET(request: Request) {
  return runDigest(request)
}

export async function POST(request: Request) {
  return runDigest(request)
}
