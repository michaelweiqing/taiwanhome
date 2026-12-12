
export const revalidate = 600

import { getAllProperties, getApprovedReels, isHighlighted, type Property } from "@/lib/data"
import { getVnCommunities } from "@/lib/vnCommunities"
import HomeClient from "./HomeClient"

export default async function HomePage() {
  const [all, reels, vnCommunities] = await Promise.all([
    getAllProperties(),
    getApprovedReels(),
    getVnCommunities(),
  ])

  // Đếm số tin thực tế đang đăng theo từng thành phố (properties + tin khách đang hiển thị)
  const cityCounts: Record<string, number> = {}
  for (const p of all) {
    const c = (p.city || "").replace("臺", "台")
    if (c) cityCounts[c] = (cityCounts[c] || 0) + 1
  }

  // "Nhà bán" = 8 căn Nổi bật (ký độc quyền / đã giảm giá; căn vừa giảm giá hoặc vừa đăng lên trước)
  // + 8 căn mới đăng nhất (không trùng 8 căn Nổi bật)
  const buys = all.filter(p => p.listing_type === "buy")
  const ts = (p: Property) => Math.max(new Date(p.posted_at).getTime() || 0, p.price_dropped_at ? new Date(p.price_dropped_at).getTime() : 0)
  const highlighted = buys.filter(isHighlighted).sort((a, b) => ts(b) - ts(a)).slice(0, 8)
  const hlIds = new Set(highlighted.map(p => p.id))
  const sales = [...highlighted, ...buys.filter(p => !hlIds.has(p.id)).slice(0, 8)]
  const rentals = all.filter(p => p.listing_type === "rent").slice(0, 8)

  return <HomeClient sales={sales} rentals={rentals} reels={reels} vnCommunities={vnCommunities} cityCounts={cityCounts} />
}
