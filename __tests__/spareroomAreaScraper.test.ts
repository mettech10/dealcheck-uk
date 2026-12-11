import { describe, it, expect } from "vitest"
import {
  areaUrl,
  districtOf,
  hasNextPage,
  isAllowedAreaUrl,
  parseAreaPage,
  parseRent,
} from "@/lib/scrapers/spareroom-area-scraper"

// Same markup as SpareRoom's /flatshare/<district> cards (checked 11 Dec 2026),
// with made-up ads.
function card(o: {
  id: string
  postcode: string
  url: string
  title?: string
  type?: string
  brand?: string
  price: string
  bills?: boolean
  room: string
  neighbourhood?: string
  img?: string
}) {
  return `<li class="listing-result" data-listing-id="${o.id}" data-listing-url="${o.url}" data-listing-title="${o.title ?? "Room"}" data-listing-brand="${o.brand ?? "free"}" data-listing-type="${o.type ?? "offered"}" data-listing-days-old="0" data-listing-available-now="1" data-listing-neighbourhood="${o.neighbourhood ?? "Fallowfield"}" data-listing-postcode="${o.postcode}" data-listing-property-type="house" data-listing-rooms-in-property="6">
  <article class="listing-card"><a class="listing-card__link" href="${o.url}">
  ${o.img === "" ? "" : `<img\n    src='${o.img ?? "//photos2.spareroom.co.uk/images/flatshare/listings/unmodified/1/2/123.jpg?height=250&amp;fit=bounds"}'>`}
  <img class="user-photo__image" alt="Photograph of the advertiser" src="https://photos2.spareroom.co.uk/images/flatshare/listings/square/9/9/99.jpg">
  <div class="listing-card__details "><div class="listing-card__description">
  <h2 class="listing-card__title">${o.title ?? "Room"}</h2>
  <p class="listing-card__price"> ${o.price} ${o.bills ? `<span class="listing-card__bills-included"> - bills <abbr title="included">inc.</abbr></span>` : ""} </p>
  <p class="listing-card__room-type"> <span class="listing-card__room offered"> ${o.room} </span> <span class="listing-card__availability"> - Available now</span> </p>
  </div></div></a></article></li>`
}

const PAGE = `<html><head><title>Rooms to Rent M14 | SpareRoom</title></head><body><ul class="listing-results">
${card({ id: "1", postcode: "M14", url: "/flatshare/fad_click.pl?fad_id=1&search_id=&offset=0", brand: "featured", price: "&pound;190 - &pound;199 pw", bills: true, room: "2 doubles", neighbourhood: "Victoria Park" })}
${card({ id: "2", postcode: "M14", url: "/flatshare/greater_manchester/rusholme/2", title: "Double &amp; ensuite", price: "&pound;695 pcm", bills: true, room: "Double room", neighbourhood: "Rusholme", img: "" })}
${card({ id: "3", postcode: "ST4", url: "/flatshare/fad_click.pl?fad_id=3&search_id=", brand: "featured", price: "&pound;570 pcm", room: "Double room" })}
${card({ id: "4", postcode: "M14", url: "/flatshare/greater_manchester/fallowfield/4", price: "&pound;1,175 pcm", room: "2 bed house" })}
${card({ id: "5", postcode: "M14", url: "/flatshare/greater_manchester/fallowfield/5", type: "wanted", price: "&pound;500 pcm", room: "Double room" })}
${card({ id: "6", postcode: "M14", url: "/flatshare/greater_manchester/fallowfield/6", price: "&pound;500 - &pound;600 pcm", room: "Single + double" })}
${card({ id: "2", postcode: "M14", url: "/flatshare/greater_manchester/rusholme/2", price: "&pound;695 pcm", room: "Double room" })}
</ul><a href="/flatshare/m14/page2">Next</a></body></html>`

describe("SpareRoom area scraper", () => {
  it("only ever builds robots-allowed area URLs", () => {
    expect(areaUrl("M14")).toBe("https://www.spareroom.co.uk/flatshare/m14")
    expect(areaUrl("M14", 2)).toBe("https://www.spareroom.co.uk/flatshare/m14/page2")
    expect(isAllowedAreaUrl(areaUrl("SW1A"))).toBe(true)
    expect(isAllowedAreaUrl(areaUrl("M14", 2))).toBe(true)
    // The pages robots.txt disallows, which the old backend scraper used.
    expect(isAllowedAreaUrl("https://www.spareroom.co.uk/flatshare/search.pl?action=search&search=M14")).toBe(false)
    expect(isAllowedAreaUrl("https://www.spareroom.co.uk/flatshare/?search_id=123")).toBe(false)
    expect(isAllowedAreaUrl("https://www.spareroom.co.uk/flatshare/m14?search_id=1")).toBe(false)
    expect(isAllowedAreaUrl("https://www.spareroom.co.uk/flatshare/flatshare_detail.pl?flatshare_id=1")).toBe(false)
    expect(isAllowedAreaUrl("https://evil.example/flatshare/m14")).toBe(false)
  })

  it("reads the district from a postcode", () => {
    expect(districtOf("m14 5la")).toBe("M14")
    expect(districtOf("SW1A 1AA")).toBe("SW1A")
    expect(districtOf("not a postcode")).toBeNull()
    expect(districtOf("")).toBeNull()
  })

  it("turns weekly and ranged prices into monthly rents", () => {
    expect(parseRent("£695 pcm")).toEqual({ min: 695, max: 695 })
    expect(parseRent("£1,175 pcm")).toEqual({ min: 1175, max: 1175 })
    expect(parseRent("£190 - £199 pw")).toEqual({ min: 823, max: 862 })
    expect(parseRent("£500 - £600 pcm")).toEqual({ min: 500, max: 600 })
    expect(parseRent("POA")).toBeNull()
  })

  it("keeps offered rooms in the district and drops the rest", () => {
    const rooms = parseAreaPage(PAGE, "M14")
    // 3 = featured ad from Stoke; 4 = whole house; 5 = room wanted; second 2 = duplicate kept by parser, deduped later.
    expect(rooms.map((r) => r.id)).toEqual(["1", "2", "6", "2"])
    const [featured, double, ranged] = rooms
    expect(featured.rentPcm).toBe(843)
    expect(featured.listingUrl).toBe("https://www.spareroom.co.uk/flatshare/flatshare_detail.pl?flatshare_id=1")
    expect(featured.area).toBe("Victoria Park (M14)")
    expect(double).toMatchObject({
      title: "Double & ensuite",
      rentPcm: 695,
      roomType: "Double room",
      billsIncluded: true,
      roomsInProperty: 6,
      listingUrl: "https://www.spareroom.co.uk/flatshare/greater_manchester/rusholme/2",
      imageUrl: "",
      source: "spareroom",
    })
    expect(ranged).toMatchObject({ rentPcm: 550, rentPcmMin: 500, rentPcmMax: 600, billsIncluded: false })
    expect(featured.imageUrl).toBe("https://photos2.spareroom.co.uk/images/flatshare/listings/unmodified/1/2/123.jpg?height=250&fit=bounds")
  })

  it("follows paging only through the area page links", () => {
    expect(hasNextPage(PAGE, "M14", 1)).toBe(true)
    expect(hasNextPage(PAGE, "M14", 2)).toBe(false)
  })

  it("returns nothing for a page with no cards", () => {
    expect(parseAreaPage("<html>SpareRoom No rooms found</html>", "M14")).toEqual([])
  })
})
