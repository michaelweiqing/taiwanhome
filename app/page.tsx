
export const revalidate = 600

import { getAllProperties, getApprovedReels } from "@/lib/data"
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

  // "Nhà bán" = gộp mục Nổi bật + Mới đăng: 8 tin bán mới nhất, badge Nổi bật tự gắn theo isHighlighted()
  const sales = all.filter(p => p.listing_type === "buy").slice(0, 8)
  const rentals = all.filter(p => p.listing_type === "rent").slice(0, 8)

  return <HomeClient sales={sales} rentals={rentals} reels={reels} vnCommunities={vnCommunities} cityCounts={cityCounts} />
}
