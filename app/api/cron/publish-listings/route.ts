// app/api/cron/publish-listings/route.ts
// Vercel Cron mỗi sáng: lấy các tin trong hàng đợi (/admin/dang-tin) và đăng lên web,
// số tin mỗi ngày theo cài đặt (mặc định 200, tính chung với chế độ nhỏ giọt). Tin chưa dịch sẽ được dịch lại trước khi đăng.
// Gửi tóm tắt cho admin qua LINE.
import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { sbRpc, sbRpcPage, retranslateQueueRow, type QueueRow } from "@/lib/listingImport"
import { refreshPoisFor } from "@/lib/poiSync"
import { autoClearStandaloneDuplicates } from "@/lib/listingQueueAuto"

export const maxDuration = 300
export const dynamic = "force-dynamic"

async function notifyAdmin(text: string) {
  const token = process.env.LINE_CHANNEL_TOKEN, userId = process.env.LINE_ADMIN_USER_ID
  if (!token || !userId) return
  await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ to: userId, messages: [{ type: "text", text }] }),
  }).catch(err => console.error("LINE notify error:", err))
}

export async function GET(req: NextRequest) {
  const cronSecret = (process.env.CRON_SECRET || "").replace(/^["'\s]+|["'\s]+$/g, "")
  if (cronSecret && (req.headers.get("authorization") || "").trim() !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }
  const token = process.env.LVR_INGEST_TOKEN // token máy chủ, được hàm SQL import_auth chấp nhận
  if (!token) return NextResponse.json({ error: "LVR_INGEST_TOKEN missing" }, { status: 500 })

  // ── Chế độ "nhỏ giọt" (Supabase pg_cron gọi mỗi 15 phút) ──
  // Rải đều chỉ tiêu "Tự đăng mỗi ngày" (import_settings.per_day, mặc định 200) trong ngày (giờ Đài Loan):
  // mỗi lượt đăng = số tin còn thiếu hôm nay ÷ số lượt 15 phút còn lại tới nửa đêm (tối đa DRIP_MAX/lượt).
  if (req.nextUrl.searchParams.get("mode") === "drip") {
    const DRIP_MAX = 6
    try {
      const cleared = await autoClearStandaloneDuplicates(token).catch(() => 0)
      const perDay = await sbRpc<number | null>("import_settings_get", { p_password: token })
      const today = await sbRpc<number>("import_published_today", { p_password: token })
      const remainingToday = Math.max(0, (perDay ?? 0) - today)
      if (!remainingToday) return NextResponse.json({ ok: true, published: 0, today, perDay, cleared })
      const tw = new Date(Date.now() + 8 * 3600_000)
      const minutesLeft = 24 * 60 - (tw.getUTCHours() * 60 + tw.getUTCMinutes())
      const slotsLeft = Math.max(1, Math.ceil(minutesLeft / 15))
      const want = Math.min(DRIP_MAX, remainingToday, Math.ceil(remainingToday / slotsLeft))

      const { rows, total: readyTotal } = await sbRpcPage<QueueRow>("import_queue_list", { p_password: token, p_status: "ready" }, 0, want + 2)
      const ids: string[] = [], problems: string[] = []
      for (let row of rows) {
        if (ids.length >= want) break
        try {
          if (!row.draft?.translated) {
            row = await retranslateQueueRow(row, token)
            if (!row.draft?.translated) { problems.push(`#${row.id} chưa dịch được`); continue }
          }
          if (row.status !== "ready") continue
          const pid = await sbRpc<string | null>("import_publish", { p_password: token, p_id: row.id })
          if (!pid) { problems.push(`#${row.id} trùng tin đã đăng, không đăng`); continue }
          ids.push(pid)
          if (row.source_url) await refreshPoisFor(token, pid, row.source_url).catch(() => {})
        } catch (e: any) {
          problems.push(`#${row.id}: ${e.message}`)
        }
      }
      // Không revalidate mỗi lần đăng (tốn ISR Writes/CPU): trang chủ tự làm mới theo revalidate=600, /listings là trang động
      return NextResponse.json({ ok: true, published: ids.length, ids, today: today + ids.length, perDay, remaining: readyTotal - ids.length, cleared, problems })
    } catch (err: any) {
      console.error("cron publish-listings drip error:", err)
      return NextResponse.json({ error: err.message || "unknown_error" }, { status: 500 })
    }
  }

  const published: string[] = [], problems: string[] = []
  try {
    await autoClearStandaloneDuplicates(token).catch(() => 0)
    // Lượt buổi sáng tính chung vào chỉ tiêu ngày; tối đa MORNING_MAX tin (giới hạn 300 giây của Vercel),
    // phần còn lại do chế độ nhỏ giọt rải đều trong ngày.
    const MORNING_MAX = 20
    const perDay = await sbRpc<number | null>("import_settings_get", { p_password: token })
    const today = await sbRpc<number>("import_published_today", { p_password: token })
    const quota = Math.min(MORNING_MAX, Math.max(0, (perDay ?? 0) - today))
    const batch = quota ? await sbRpc<QueueRow[]>("import_next_batch", { p_password: token }) : []
    for (let row of batch) {
      if (published.length >= quota) break
      try {
        if (!row.draft?.translated) {
          row = await retranslateQueueRow(row, token)
          if (!row.draft?.translated) { problems.push(`#${row.id} chưa dịch được`); continue }
        }
        // Chỉ đăng tin đủ ảnh (≥3) hoặc đã được admin bấm "cho vào lịch đăng"
        if (row.status !== "ready") continue
        const pid = await sbRpc<string | null>("import_publish", { p_password: token, p_id: row.id })
        if (!pid) { problems.push(`#${row.id} ${row.draft.title_zh}: trùng với tin đã đăng, không đăng`); continue }
        published.push(`• ${row.draft.title_vi || row.draft.title_zh}\n  https://8386.tw/listings/${pid}`)
        // Lấy luôn tiện ích xung quanh (生活機能) từ 永慶 cho tin vừa đăng (lỗi thì bỏ qua, cron sync sẽ bù sau)
        if (row.source_url) await refreshPoisFor(token, pid, row.source_url)
      } catch (e: any) {
        problems.push(`#${row.id} ${row.draft?.title_zh || row.source_url}: ${e.message}`)
      }
    }
    if (published.length) { revalidatePath("/"); revalidatePath("/listings") }

    const needPhotos = (await sbRpcPage<QueueRow>("import_queue_list", { p_password: token, p_status: "needs_photos" }, 0, 0)).total
    const ready = (await sbRpcPage<QueueRow>("import_queue_list", { p_password: token, p_status: "ready" }, 0, 0)).total
    if (published.length || problems.length || needPhotos) {
      await notifyAdmin(
        `🏠 8386 tự đăng tin hôm nay: ${published.length} căn\n` +
        (published.length ? published.join("\n") + "\n" : "") +
        (problems.length ? `\n⚠️ Lỗi:\n${problems.join("\n")}\n` : "") +
        `\n📋 Hàng đợi: ${ready} sẵn sàng · ${needPhotos} cần thêm ảnh\nhttps://8386.tw/admin/dang-tin`
      )
    }
    return NextResponse.json({ ok: true, published: published.length, problems })
  } catch (err: any) {
    console.error("cron publish-listings error:", err)
    return NextResponse.json({ error: err.message || "unknown_error" }, { status: 500 })
  }
}
