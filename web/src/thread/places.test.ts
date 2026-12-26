import { describe, expect, it } from "vitest";

import { pageOf, placeAt } from "./places";

const none = new URLSearchParams();

describe("placeAt", () => {
  it.each([
    ["/", "today"],
    ["/yapilacaklar", "today"],
    ["/bildirimler", "today"],
    ["/islemler", "moves"],
    ["/takvim", "moves"],
    ["/akis", "moves"],
    ["/ay-sonu/2026-10", "months"],
    ["/degerlendirme", "months"],
    ["/hesaplar/teb-1", "accounts"],
    ["/doviz", "accounts"],
    ["/abonelikler", "regular"],
    ["/belgeler/abc", "papers"],
    ["/faturalar", "papers"],
    ["/ayarlar", "settings"],
    ["/kurallar", "settings"],
    ["/sistem", "settings"],
    ["/kurulum/claude", "settings"],
  ])("%s belongs to %s", (address, place) => {
    expect(placeAt(address)?.key).toBe(place);
  });

  it("is none for an address that is no page", () => {
    expect(placeAt("/boyle-bir-yer-yok")).toBeNull();
  });
});

describe("pageOf", () => {
  it("keeps the page on a wide window while another thing of its list is chosen", () => {
    expect(pageOf("/hesaplar/a", none, true)).toBe(pageOf("/hesaplar", none, true));
    expect(pageOf("/islemler", new URLSearchParams("satir=1"), true)).toBe(pageOf("/islemler", none, true));
    expect(pageOf("/belgeler/a", none, true)).not.toBe(pageOf("/belgeler", none, true));
  });

  it("opens what is chosen as a page of its own on a phone, and no page for a filter", () => {
    expect(pageOf("/islemler", new URLSearchParams("satir=1"), false)).not.toBe(pageOf("/islemler", none, false));
    expect(pageOf("/hesaplar/a", none, false)).not.toBe(pageOf("/hesaplar", none, false));
    expect(pageOf("/islemler", new URLSearchParams("q=market"), false)).toBe(pageOf("/islemler", none, false));
  });
});
