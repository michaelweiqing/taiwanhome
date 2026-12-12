"use client"
import Link from "next/link"
import Image from "next/image"
import { useState } from "react"
import type { Property } from "@/lib/data"
import { formatPrice, pingToM2, isHighlighted } from "@/lib/data"
import { useLang } from "@/context/LangContext"
import { useFavorites } from "@/hooks/useFavorites"
import { Home, Star, Camera, Heart, MapPin, BedDouble, ShowerHead, Ruler, Building2 } from "lucide-react"

const TYPE_ZH: Record<string,string> = { apartment:"公寓", house:"透天厝", studio:"套房", villa:"套房/雅房", shop:"店面", land:"土地", factory:"廠房", apartment_walkup:"公寓無電梯" }
const TYPE_VI: Record<string,string> = { apartment:"Chung cư", house:"Nhà phố", studio:"Studio", villa:"Phòng đơn", shop:"Mặt bằng", land:"Đất", factory:"Công xưởng", apartment_walkup:"Chung cư thang bộ" }
// Tự động phân loại apartment: 無電梯公寓 hay 華廈/大樓
function getPropertyTypeLabel(p: Property, lang: "zh" | "vi"): string {
  if (p.property_type !== "apartment") {
    return lang === "zh"
      ? (TYPE_ZH[p.property_type] ?? p.property_type)
      : (TYPE_VI[p.property_type] ?? p.property_type)
  }
  const hasElevator =
    (p.features    ?? []).some(f => f === "電梯") ||
    (p.features_vi ?? []).some(f => f === "Thang máy")
  const isWalkUp = p.total_floors < 6 && !hasElevator
  return lang === "zh"
    ? (isWalkUp ? "無電梯公寓" : "華廈/大樓")
    : (isWalkUp ? "Chung cư thang bộ" : "Chung cư thang máy")
}
export default function PropertyCard({ property: p }: { property: Property }) {
  const { lang, t } = useLang()
  const { toggle, isFavorite } = useFavorites()
  const fav = isFavorite(p.id)
  const [imgErr, setImgErr] = useState(false)

  const title    = lang==="zh" ? p.title_zh  : p.title_vi
  const district = lang==="zh" ? p.district  : p.district_vi
  const city     = lang==="zh" ? p.city      : p.city_vi
  const ptype    = getPropertyTypeLabel(p, lang)

  const img = (!imgErr && p.images?.[0]) ? p.images[0] : null

  // Hiển thị tầng: nếu là số thì "X/YF", nếu là chữ thì dịch sang VI nếu cần
  const FLOOR_VI: Record<string, string> = { "整棟": "Cả căn", "全層": "Toàn tầng" }
  const floorLabel = (() => {
    const num = Number(p.floor)
    if (!isNaN(num) && String(p.floor).trim() !== "") {
      return `${p.floor}/${p.total_floors}F`
    }
    const display = (lang==="vi" && FLOOR_VI[p.floor]) ? FLOOR_VI[p.floor] : p.floor
    return `${display}/${p.total_floors}F`
  })()

  return (
    <div className="bg-white rounded-2xl overflow-hidden border border-gray-100 hover:border-gray-200 hover:shadow-lg transition-all duration-200 flex flex-col group">

      {/* Ảnh */}
      <Link href={`/listings/${p.id}`} className="relative block shrink-0">
        <div className="aspect-[4/3] bg-gradient-to-br from-gray-100 to-gray-50 overflow-hidden relative">
          {img ? (
            <Image src={img} alt={title} fill onError={() => setImgErr(true)}
              quality={85}
              sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
              className="object-cover group-hover:scale-[1.03] transition duration-500" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2">
              <Home size={36} strokeWidth={1.5} className="text-gray-200" />
              <span className="text-xs text-gray-400">{ptype}</span>
            </div>
          )}

          {/* Overlay gradient */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />

          {/* Badges trên trái */}
          <div className="absolute top-2.5 left-2.5 flex flex-col gap-1">
            {p.is_new && (
              <span className="bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                {t.new}
              </span>
            )}
            {isHighlighted(p) && (
              <span className="bg-amber-400 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm inline-flex items-center gap-1">
                <Star size={10} strokeWidth={2.5} fill="currentColor" /> {t.featured}
              </span>
            )}
          </div>

          {/* Badge phải — loại giao dịch */}
          <span className={`absolute top-2.5 right-2.5 text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-sm ${
            p.listing_type==="rent" ? "bg-blue-600" : "bg-emerald-600"
          }`}>
            {p.listing_type==="rent" ? t.forRent : t.forSale}
          </span>

          {/* Số ảnh */}
          {(p.images?.length ?? 0) > 1 && (
            <span className="absolute bottom-2.5 right-2.5 bg-black/50 backdrop-blur-sm text-white text-[10px] px-2 py-0.5 rounded-full inline-flex items-center gap-1">
              <Camera size={11} strokeWidth={2.2} /> {p.images.length}
            </span>
          )}
        </div>
      </Link>

      {/* Nội dung */}
      <div className="p-3.5 flex flex-col flex-1">

        {/* Giá + tim */}
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div>
            <span className="text-red-600 font-bold text-xl leading-none">{formatPrice(p, lang)}</span>
            {p.price_per_ping && p.listing_type !== "rent" && (
              <span className="text-gray-400 text-[11px] ml-1">
                · {p.price_per_ping}萬/{t.pingUnit}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[10px] text-gray-300 font-mono leading-none mt-0.5">{p.id}</span>
            <button onClick={e => { e.preventDefault(); e.stopPropagation(); toggle(p.id) }}
              className="leading-none mt-0.5 hover:scale-110 transition">
              <Heart size={18} strokeWidth={2} fill={fav ? "currentColor" : "none"}
                className={fav ? "text-red-500" : "text-gray-300"} />
            </button>
          </div>
        </div>

        {/* Tiêu đề */}
        <Link href={`/listings/${p.id}`}>
          <p className="text-gray-900 text-sm font-semibold leading-snug line-clamp-2 hover:text-red-600 transition mb-1.5">
            {title}
          </p>
        </Link>

        {/* Địa chỉ */}
        <div className="flex items-center gap-1 text-xs text-gray-400 mb-2.5">
          <MapPin size={12} strokeWidth={2.2} className="shrink-0" />
          <span className="line-clamp-1">{district}, {city}</span>
          <span className="text-gray-200 mx-0.5">·</span>
          <span className="shrink-0">{ptype}</span>
        </div>

        {/* Thông số — 4 cột */}
        <div className="grid grid-cols-4 gap-1 mb-2.5">
          {[
            { Icon: BedDouble,  val: `${p.bedrooms}${t.bedrooms}` },
            { Icon: ShowerHead, val: `${p.bathrooms}${t.bathrooms}` },
            { Icon: Ruler,      val: `${p.area_ping}${t.pingUnit}` },
            { Icon: Building2,  val: floorLabel },
          ].map(({ Icon, val }) => (
            <div key={val} className="bg-gray-50 rounded-lg py-1.5 flex flex-col items-center gap-0.5">
              <Icon size={14} strokeWidth={2} className="text-gray-400" />
              <span className="text-[10px] text-gray-600 font-medium leading-none">{val}</span>
            </div>
          ))}
        </div>

        {/* Tuổi nhà */}
        <div className="mt-auto flex items-center justify-end">
          <span className="text-[11px] text-gray-400">
            {lang === "zh" ? `${p.age}${t.yearUnit}屋` : `Nhà ${p.age}${t.yearUnit}`}
          </span>
        </div>
      </div>
    </div>
  )
}
