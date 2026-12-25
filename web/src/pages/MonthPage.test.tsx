import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

import type { MonthEndAccount } from "../api/types";
import { renderScreen } from "../test/render";
import { monthEndDetail, server } from "../test/server";
import MonthPage from "./MonthPage";

afterEach(() => localStorage.clear());

const open = (month: string) => renderScreen(<MonthPage />, { path: `/ay-sonu/${month}`, route: "/ay-sonu/:ay" });
/** Opens October with its accounts changed, and more of them beside, each like the closed list but for what it says. */
function openWith(change: (a: MonthEndAccount) => MonthEndAccount, ...more: Partial<MonthEndAccount>[]) {
  const detail = monthEndDetail();
  const closed = detail.accounts.find((a) => a.status === "closed" && a.blocking)!;
  const accounts = [...detail.accounts.map(change), ...more.map((own) => ({ ...closed, ...own }))];
  server.use(http.get("/api/month-end/:month", () => HttpResponse.json({ ...detail, accounts })));
  open("2026-10");
}
const card = (name: string) => screen.findByRole("region", { name });
const detailed = () => localStorage.setItem("iplikci.view", "detailed");
// A month's spending on the İşlemler screen: its days and the kinds the spending counts.
const SPENT = (month: string, last: number) =>
  `/islemler?from=${month}-01&to=${month}-${last}&kind=purchase&kind=refund&kind=interest_fee`;

describe("MonthPage: the month and its accounts", () => {
  it("names the month with its status and the closing in a sentence", async () => {
    open("2026-10");
    expect(screen.getByRole("heading", { level: 1, name: "Ekim 2026" })).toBeInTheDocument();
    expect(await screen.findByText("Bitti")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Örnek Kart •1234: 19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek. Önceki 6 tam ayda bu " +
          "günlerde ortalama 750 TL harcanmıştı: gider biraz artabilir.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ay sonu" })).toHaveAttribute("href", "/ay-sonu");
  });

  it("tells each account's documents and what the next one adds", async () => {
    open("2026-10");
    const accounts = await card("Hesapların belgeleri");
    expect(
      within(accounts).getByText("1 hesap tamam. 1 hesabın belgesini bankadan indirip göndermeniz gerekiyor."),
    ).toBeInTheDocument();
    expect(within(accounts).getByRole("link", { name: "Örnek Kart •1234" })).toHaveAttribute(
      "href",
      "/hesaplar/teb-1234",
    );
    expect(
      within(accounts).getByText("19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek (ekstre gecikti)"),
    ).toBeInTheDocument();
    expect(within(accounts).getByText("Gecikti")).toBeInTheDocument();
    expect(within(accounts).getByText("Ayı bekletmez")).toBeInTheDocument(); // the brokerage account
    expect(within(accounts).getAllByText("Tamam")).toHaveLength(2);
  });

  it("adds the days covered, the documents with their checks and the receipts in the detailed view", async () => {
    detailed();
    open("2026-10");
    const table = within(await card("Hesapların belgeleri")).getByRole("table");
    const card1234 = within(table).getAllByRole("row")[1]!;
    expect(within(card1234).getByText("18/31 gün belgeyle kapsandı")).toBeInTheDocument();
    expect(within(card1234).getByText("Kapsanmayan günler: 19.10.2026 – 31.10.2026")).toBeInTheDocument();
    expect(within(card1234).getByText("Sonraki kesim 18.11.2026")).toBeInTheDocument();
    expect(within(card1234).getByRole("link", { name: "Kart ekstresi, 01.10.2026 – 18.10.2026" })).toHaveAttribute(
      "href",
      `/belgeler/${"d".repeat(64)}`,
    );
    expect(within(card1234).getByText("Tutarlı")).toBeInTheDocument();
    expect(
      within(card1234).getByText(
        "Dekontlar: 3 eşleşti, 2 geçici, 1 ekstrede yok, 0 ekstresi gelmemiş günlerde",
      ),
    ).toBeInTheDocument();
  });

  it("marks a next cut the statement does not print as reckoned", async () => {
    const detail = monthEndDetail();
    const accounts = detail.accounts.map((a) => (a.next_cut ? { ...a, next_cut_printed: false } : a));
    server.use(http.get("/api/month-end/:month", () => HttpResponse.json({ ...detail, accounts })));
    detailed();
    open("2026-10");
    const table = within(await card("Hesapların belgeleri")).getByRole("table");
    const card1234 = within(table).getAllByRole("row")[1]!;
    expect(within(card1234).getByText("Sonraki kesim ~18.11.2026 (tahmini: ekstre yazmıyor)")).toBeInTheDocument();
  });

  it("says a statement its bank has yet to make does not wait on the user", async () => {
    openWith((a) => (a.next_cut ? { ...a, late: false, to_come: true, to_fetch: false } : a));
    const closing = await card("Hesapların belgeleri");
    expect(
      within(closing).getByText(
        "1 hesap tamam. 1 hesabın kalan günleri sonraki belgesiyle eklenecek; şimdilik yapacağınız bir şey yok.",
      ),
    ).toBeInTheDocument();
    expect(within(closing).getByText("Henüz çıkmadı")).toBeInTheDocument();
    expect(within(closing).queryByText("Bekleniyor")).not.toBeInTheDocument();
  });

  it("counts only the documents the user has to download, never a statement not out or a quiet card's", async () => {
    const quiet = { waiting_for: "19–31 Ekim, kart kullanılmadıysa eklenecek bir şey yok", next_cut: "2026-10-28" };
    openWith(
      (a) => (a.next_cut ? { ...a, late: false, to_come: true, to_fetch: false } : a),
      { status: "waiting", label: "Bekleniyor", account: { id: "ornek-5678", label: "Örnek Kart •5678" }, ...quiet },
      {
        status: "missing",
        label: "Belge eksik",
        account: { id: "ornek-9876", label: "Örnek Hesap •9876" },
        waiting_for: "25–31 Ekim için hesap dökümü eksik",
        to_fetch: true,
      },
    );
    const closing = await card("Hesapların belgeleri");
    expect(
      within(closing).getByText(
        "1 hesap tamam. 1 hesabın belgesini bankadan indirip göndermeniz gerekiyor. " +
          "2 hesabın kalan günleri sonraki belgesiyle eklenecek.",
      ),
    ).toBeInTheDocument();
  });

  it("counts the accounts whose documents want a look", async () => {
    openWith((a) => (a.next_cut ? { ...a, status: "check", label: "Kontrol edin", to_fetch: false } : a));
    const closing = await card("Hesapların belgeleri");
    expect(
      within(closing).getByText("1 hesap tamam. 1 hesabın belgesine bakmanız gerekiyor."),
    ).toBeInTheDocument();
  });

  it("says a month no account has documents for", async () => {
    server.use(
      http.get("/api/month-end/:month", () =>
        HttpResponse.json(
          monthEndDetail("2026-10", { accounts: [], count: 0, groups: [], categories: [], merchants: [] }),
        ),
      ),
    );
    open("2026-10");
    expect(await screen.findByText("Bu ay için hiçbir hesabın belgesi yok.")).toBeInTheDocument();
    expect(within(await card("Para nereye gitti")).getByText("Bu ay harcama yok.")).toBeInTheDocument();
  });
});

describe("MonthPage: the totals", () => {
  it("does not compare a month that is not closed", async () => {
    detailed();
    open("2026-10");
    const totals = await card("Toplamlar");
    expect(
      within(totals).getByText(
        "Önceki aylarla karşılaştırma, ayın bütün belgeleri gelince yapılır.",
      ),
    ).toBeInTheDocument();
    expect(within(totals).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Kalem", "Bu ay"]);
  });

  it("compares a closed month with the month before and the typical month of complete months", async () => {
    detailed();
    open("2026-09");
    const totals = await card("Toplamlar");
    expect(within(totals).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Kalem",
      "Bu ay",
      "Önceki ay",
      "Tipik ay",
    ]);
    expect(within(totals).getByText("Önceki aya göre gider 854,43 TL fazla.")).toBeInTheDocument();
    const typical = within(totals).getByText(/ortanca gideri: 20\.302,99 TL\.$/);
    expect(typical).toHaveTextContent("Tipik ay, bu aydan önceki 6 tam ayın ortanca gideri: 20.302,99 TL.");
    expect(within(typical).getByRole("button", { name: "tam ayın" })).toBeInTheDocument(); // the glossary's word
  });

  it("does not compare with a month before that is not closed", async () => {
    open("2026-08");
    const totals = await card("Toplamlar");
    expect(
      within(totals).getByText("Önceki ayın belgeleri tamamlanmadığı için onunla karşılaştırılmıyor."),
    ).toBeInTheDocument();
    expect(within(totals).queryByText(/^Önceki aya göre/)).not.toBeInTheDocument();
  });

  it("says the income is not known, and why, when no list covers half the month", async () => {
    open("2026-11");
    const totals = await card("Toplamlar");
    expect(
      within(totals).getByText("Gider 840,50 TL; bu ay için hesap dökümü yok: gelir bilinmiyor."),
    ).toBeInTheDocument();
  });

  it("says what the month set aside and what of, each part leading to its rows", async () => {
    const detail = monthEndDetail("2026-10");
    const totals = {
      ...detail.month.totals,
      saving: { minor: 1150000, currency: "TRY" },
      saving_parts: [
        {
          part: "fx" as const,
          category: "",
          label: "Döviz",
          amount: { minor: 1250000, currency: "TRY" },
          link: { screen: "transactions" as const, id: "", query: { from: "2026-10-01", to: "2026-10-31", saving: "fx" } },
        },
        {
          part: "deposit" as const,
          category: "",
          label: "Vadeli hesap",
          amount: { minor: -100000, currency: "TRY" },
          link: {
            screen: "transactions" as const,
            id: "",
            query: { from: "2026-10-01", to: "2026-10-31", saving: "deposit" },
          },
        },
      ],
    };
    server.use(
      http.get("/api/month-end/2026-10", () =>
        HttpResponse.json({ ...detail, month: { ...detail.month, totals } }),
      ),
    );
    open("2026-10");
    const found = await card("Toplamlar");
    const saving = within(found).getByText("Birikim (BES, yatırım, döviz, altın, vadeli hesap)").nextElementSibling;
    expect(saving).toHaveTextContent("11.500,00 TL");
    expect(within(found).getByRole("link", { name: "Döviz: 12.500,00 TL" })).toHaveAttribute(
      "href",
      "/islemler?from=2026-10-01&to=2026-10-31&saving=fx",
    );
    expect(within(found).getByRole("link", { name: "Vadeli hesap: 1.000,00 TL çıktı" })).toBeInTheDocument();
  });

  it("puts where the income comes from under the income", async () => {
    open("2026-10");
    const totals = await card("Toplamlar");
    const income = within(totals).getByText("Gelir").nextElementSibling;
    expect(income).toHaveTextContent("40.000,00 TLhesap dökümlerindeki gelen para");
  });

  it("draws the months since the first with spending, naming the highest and the lowest of the closed ones", async () => {
    open("2026-10");
    const trend = await card("Son 12 ayın gideri");
    // June has a statement to check, July misses a list's days and October waits for a statement: none is ranked.
    expect(
      await within(trend).findByText(
        "Ocak 2026 – Ekim 2026: kapanmış aylardan en yüksek 28.727,99 TL (Nisan 2026), en düşük 19.847,99 TL " +
          "(Ağustos 2026). Tipik ay, önceki 6 tam ayın ortancası: 20.302,99 TL.",
      ),
    ).toBeInTheDocument();
    expect(
      within(trend).getByText("Belgeleri tamamlanmayan aylar bu sıralamada yok: Haziran 2026, Temmuz 2026, Ekim 2026."),
    ).toBeInTheDocument();
  });

  it("opens a month's spending on the İşlemler screen from its bar, and says so under the chart", async () => {
    const { location } = open("2026-10");
    const trend = await card("Son 12 ayın gideri");
    expect(within(trend).getByText("Bir aya tıklayın: o ayın giderleri listelenir.")).toBeInTheDocument();
    const bars = trend.querySelectorAll("rect[fill='transparent']");
    await userEvent.pointer({ keys: "[MouseLeft]", target: bars[5] as Element }); // June
    expect(location()).toBe(SPENT("2026-06", 30));
  });

  it("names the trend's months in its table with links to their spending", async () => {
    open("2026-10");
    const trend = await card("Son 12 ayın gideri");
    await userEvent.click(within(trend).getByRole("tab", { name: "Tablo" }));
    expect(within(trend).getByRole("link", { name: "Ağustos 2026" })).toHaveAttribute("href", SPENT("2026-08", 31));
  });
});

describe("MonthPage: where the money went and the rows", () => {
  it("shows the spending by group and the merchants it went to most, each leading to its rows", async () => {
    open("2026-10");
    const spending = await card("Para nereye gitti");
    expect(
      within(spending).getByText("8 harcama, toplam 20.327,99 TL; en büyük pay Ev: 16.050,00 TL."),
    ).toBeInTheDocument();
    expect(within(spending).getByRole("link", { name: "Ayın işlemlerini göster" })).toHaveAttribute(
      "href",
      "/islemler?from=2026-10-01&to=2026-10-31",
    );
    expect(within(spending).getByRole("link", { name: "Örnek Market" })).toHaveAttribute(
      "href",
      `${SPENT("2026-10", 31)}&merchant=%C3%96rnek+Market`,
    );
    const group = within(spending).getByRole("link", { name: "Ev" });
    expect(group).toHaveAttribute("href", `${SPENT("2026-10", 31)}&group=Ev`);
  });

  it("lists every level, category and merchant in the detailed view, each leading to its rows", async () => {
    detailed();
    open("2026-10");
    const spending = await card("Para nereye gitti");
    const levels = within(spending).getByRole("figure", { name: "Gerekliliğe göre gider" });
    expect(within(levels).getByRole("link", { name: "Gereksiz" })).toHaveAttribute(
      "href",
      `${SPENT("2026-10", 31)}&necessity=unnecessary`,
    );
    const categories = within(spending).getByRole("table", { name: "Kategoriler" });
    expect(within(categories).getByRole("link", { name: "Kira" })).toHaveAttribute(
      "href",
      `${SPENT("2026-10", 31)}&category=Kira`,
    );
    expect(within(spending).getByRole("table", { name: "İşyerleri" })).toBeInTheDocument();
  });

  it("tells the regular payments paid and those expected", async () => {
    open("2026-10");
    const regular = await card("Düzenli ödemeler");
    expect(within(regular).getByText("2 ödeme yapıldı, 1 ödeme bekleniyor.")).toBeInTheDocument();
    expect(within(regular).getByText("Bekleniyor: 22.10.2026")).toBeInTheDocument();
    expect(within(regular).getByText("Ödendi: 15.000,00 TL")).toBeInTheDocument();
  });

  it("says a past month not closed may miss a regular payment on the days no document covers", async () => {
    const caveat = "Belgesi daha gelmemiş günlerdeki ödemeler burada görünmeyebilir.";
    open("2026-07"); // July misses a list's first days
    expect(within(await card("Düzenli ödemeler")).getByText(caveat)).toBeInTheDocument();
  });

  it("says nothing of the kind for a closed month", async () => {
    open("2026-09");
    expect(within(await card("Düzenli ödemeler")).queryByText(/^Belgesi daha gelmemiş/)).not.toBeInTheDocument();
  });

  it("opens a big purchase's detail at the side", async () => {
    const user = userEvent.setup();
    const view = open("2026-10");
    const big = await card("Büyük harcamalar");
    expect(within(big).getByText("1 büyük, tek seferlik harcama; toplam 15.000,00 TL.")).toBeInTheDocument();
    await user.click(within(big).getByRole("link", { name: "Örnek Ev Sahibi" }));
    await waitFor(() => expect(view.location()).toBe(`/ay-sonu/2026-10?satir=${"c1".repeat(10)}`));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("lists the provisional rows and the receipts no statement shows, saying what each are", async () => {
    open("2026-10");
    const provisional = await card("Geçici kayıtlar");
    expect(within(provisional).getByText(/^Yalnızca dekont ya da banka bildiriminde görünen/)).toBeInTheDocument();
    expect(within(provisional).getByRole("link", { name: "Örnek Kafe" })).toBeInTheDocument();
    const unmatched = await card("Ekstrede görünmeyen kanıtlar");
    expect(within(unmatched).getByRole("link", { name: "Örnek Kitapçı" })).toBeInTheDocument();
  });

  it("says when there are no such rows", async () => {
    server.use(
      http.get("/api/month-end/:month", () =>
        HttpResponse.json(monthEndDetail("2026-10", { big: [], provisional: [], unmatched: [] })),
      ),
    );
    open("2026-10");
    const big = await card("Büyük harcamalar");
    expect(within(big).getByText("Bu ay büyük, tek seferlik bir harcama yok.")).toBeInTheDocument();
    expect(within(await card("Geçici kayıtlar")).getByText("Geçici kayıt yok.")).toBeInTheDocument();
    const unmatched = await card("Ekstrede görünmeyen kanıtlar");
    expect(within(unmatched).getByText("Ekstrede görünmeyen kanıt yok.")).toBeInTheDocument();
  });
});

describe("MonthPage: moving between months", () => {
  it("leads to the month before and the month after", async () => {
    open("2026-10");
    const months = await screen.findByRole("navigation", { name: "Aylar arasında gezinme" });
    const before = within(months).getByRole("link", { name: "Önceki ay: Eylül 2026" });
    const after = within(months).getByRole("link", { name: "Sonraki ay: Kasım 2026" });
    expect(before).toHaveAttribute("href", "/ay-sonu/2026-09");
    expect(after).toHaveAttribute("href", "/ay-sonu/2026-11");
  });

  it("has no month after the one that runs now", async () => {
    open("2026-11");
    const months = await screen.findByRole("navigation", { name: "Aylar arasında gezinme" });
    expect(within(months).getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual([
      "Önceki ay: Ekim 2026",
    ]);
  });

  it("says an address that names no month has no page, and asks for nothing", async () => {
    let asked = 0;
    server.use(
      http.get("/api/month-end/:month", () => {
        asked += 1;
        return HttpResponse.json(monthEndDetail());
      }),
    );
    open("2026-13");
    expect(await screen.findByText("Bu adreste bir ay yok")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ayları göster" })).toHaveAttribute("href", "/ay-sonu");
    expect(asked).toBe(0);
  });

  it("says a month to come has not started", async () => {
    open("2027-01");
    expect(await screen.findByText("Ocak 2027 henüz başlamadı")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Toplamlar" })).not.toBeInTheDocument();
  });

  it("says the month could not be read and asks again", async () => {
    let asked = 0;
    server.use(
      http.get("/api/month-end/:month", () => {
        asked += 1;
        return asked === 1
          ? HttpResponse.json({ code: "busy", title: "Analiz sürüyor; birazdan yeniden deneyin." }, { status: 503 })
          : HttpResponse.json(monthEndDetail());
      }),
    );
    const user = userEvent.setup();
    open("2026-10");
    expect(await screen.findByText("Analiz sürüyor; birazdan yeniden deneyin.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yeniden dene" }));
    expect(await card("Toplamlar")).toBeInTheDocument();
  });
});
