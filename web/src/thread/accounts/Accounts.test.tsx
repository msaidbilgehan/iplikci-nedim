import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccountItem, AccountPage } from "../../api/types";
import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import { accountItem, accountPage, ACCOUNTS, CARD_PAGE, FX_PAGE, HOLDINGS, NOW, server, tl } from "../../test/server";
import { Message } from "../parts/message";
import Accounts from "./Accounts";

beforeEach(() => stubWindow(1440, 900));
afterEach(() => vi.unstubAllGlobals());

const CASH = "teb-123456789";
const CARD = ACCOUNTS.groups[0]?.accounts[0]?.account.id ?? "";
const EURO = ACCOUNTS.groups[2]?.accounts[0]?.account.id ?? "";

const open = (path = "/hesaplar") => ({
  user: userEvent.setup(),
  ...renderScreen(
    <>
      <Routes>
        <Route path="/hesaplar" element={<Accounts />} />
        <Route path="/hesaplar/:id" element={<Accounts />} />
        <Route path="*" element={<p>başka sayfa</p>} />
      </Routes>
      <Message />
    </>,
    { path },
  ),
});
const beside = () => screen.getByRole("complementary");
const shows = (id: string, page: AccountPage) =>
  server.use(http.get(`/api/accounts/${id}`, () => HttpResponse.json(page)));
const holds = (...accounts: AccountItem[]) =>
  server.use(
    http.get("/api/accounts", () =>
      HttpResponse.json({
        ...ACCOUNTS,
        groups: [{ group: "current", assets: tl(0), debts: tl(0), total: tl(0), unvalued: 0, accounts }],
        closed: [],
      }),
    ),
  );

describe("Hesaplar: where the money is", () => {
  it("says what is the user's once the debts are out, in lira or in another unit", async () => {
    const { user } = open();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^Borçlar çıkınca 12\.500\sTL sizin\.$/);
    await user.click(await screen.findByRole("radio", { name: "Euro" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Borçlar çıkınca 6\.521\s€ sizin\.$/);
    // No document and no provider gives a dollar rate: it is no choice.
    expect(screen.queryByRole("radio", { name: "Dolar" })).not.toBeInTheDocument();
  });

  it("says that nothing is owed, and how much is owed beyond what there is", async () => {
    server.use(
      http.get("/api/accounts", () =>
        HttpResponse.json({ ...ACCOUNTS, groups: ACCOUNTS.groups.slice(1), debts: tl(0), total: tl(1950000) }),
      ),
    );
    const { unmount } = open();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^Toplam 19\.500\sTL sizin, borcunuz yok\.$/);
    unmount();
    server.use(http.get("/api/accounts", () => HttpResponse.json({ ...ACCOUNTS, total: tl(-430000) })));
    open();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^Borçlarınız paranızdan 4\.300\sTL fazla\.$/);
  });

  it("tells a card's debt alone while no document says what is on an account", async () => {
    const cards = ACCOUNTS.groups.filter((group) => group.accounts.every((one) => one.group === "cards"));
    server.use(
      http.get("/api/accounts", () =>
        HttpResponse.json({ ...ACCOUNTS, groups: cards, closed: [], assets: tl(0), total: tl(-1500000) }),
      ),
    );
    open();
    expect(await screen.findByRole("heading", { level: 1, name: /^Kart borcunuz 15\.000\sTL\.$/ })).toBeVisible();
    expect(screen.getByText(/^Hesaplarınızda ne kadar olduğu belgelerde yok\. Birinin dökümü gelince/)).toBeVisible();
    expect(screen.queryByText(/paranızdan/)).not.toBeInTheDocument();
  });

  it("says that nothing tells what there is while the documents name accounts alone", async () => {
    const groups = ACCOUNTS.groups
      .filter((group) => group.accounts.every((one) => one.group !== "cards"))
      .map((group) => ({ ...group, accounts: group.accounts.map((one) => ({ ...one, balance: null, value: null })) }));
    server.use(
      http.get("/api/accounts", () =>
        HttpResponse.json({ ...ACCOUNTS, groups, closed: [], assets: tl(0), debts: tl(0), total: tl(0) }),
      ),
    );
    open();
    expect(
      await screen.findByRole("heading", { level: 1, name: "Hesaplarınızda ne kadar olduğu belgelerde yok." }),
    ).toBeVisible();
    // No side adds up to zero, and there is nothing to draw.
    expect(screen.getByRole("heading", { level: 2, name: /^Günlük hesaplar/ })).not.toHaveTextContent(/TL/);
    expect(screen.queryByRole("list", { name: "Para hangi hesapta" })).not.toBeInTheDocument();
  });

  it("says that nothing is owed only when a document tells it of every card and loan", async () => {
    const [card] = ACCOUNTS.groups.flatMap((group) => group.accounts.filter((one) => one.group === "cards"));
    const clear = { ...card!, value: tl(0), balance: tl(0) };
    const loan = {
      ...card!,
      account: { id: "banka-kredi", label: "Örnek Kredi" },
      group: "loan" as const,
      type: "loan" as const,
      value: null,
      balance: null,
    };
    const groups = (accounts: (typeof clear)[]) => [{ ...ACCOUNTS.groups[0]!, accounts }];
    server.use(http.get("/api/accounts", () => HttpResponse.json({ ...ACCOUNTS, groups: groups([clear]), closed: [] })));
    const { unmount } = open();
    expect(await screen.findByRole("heading", { level: 2, name: /^Kartlar ve krediler/ })).toHaveTextContent("borç yok");
    unmount();
    server.use(
      http.get("/api/accounts", () => HttpResponse.json({ ...ACCOUNTS, groups: groups([clear, loan as never]), closed: [] })),
    );
    open();
    expect(await screen.findByRole("heading", { level: 2, name: /^Kartlar ve krediler/ })).not.toHaveTextContent("borç yok");
  });

  it("lists the accounts by side, each side with its sum", async () => {
    open();
    const list = await screen.findByRole("region", { name: "Hesaplar" });
    expect(within(list).getByRole("heading", { name: /^Günlük hesaplar.*1\.000\sTL$/ })).toBeVisible();
    expect(within(list).getByRole("heading", { name: /^Kenarda.*18\.500\sTL$/ })).toBeVisible();
    expect(within(list).getByRole("heading", { name: /^Kartlar ve krediler.*7\.000\sTL borç$/ })).toBeVisible();
    expect(await within(list).findByText("son gün 25 Kasım")).toBeVisible();
    expect(within(list).getByText(/^500,00\s€, 4 Kasım bakiyesi$/)).toBeVisible();
    expect(within(list).getByText("bakiyesi hiçbir belgede yazmıyor")).toBeVisible();
  });

  it("folds the accounts with next to nothing on them and the closed ones", async () => {
    const small = (id: string, minor: number) =>
      accountItem({ account: { id, label: `Örnek ${id}` }, balance: tl(minor), value: tl(minor) });
    holds(accountItem({ balance: tl(5_000_000), value: tl(5_000_000) }), small("bir", 1974), small("iki", 0));
    const { user } = open();
    const fold = await screen.findByText(/^Neredeyse boş 2 hesap, 20\sTL$/);
    expect(screen.getByRole("link", { name: /^Örnek bir/, hidden: true })).not.toBeVisible();
    await user.click(fold);
    expect(screen.getByRole("link", { name: /^Örnek bir/ })).toBeVisible();
  });

  it("draws a bundle for every account that has something, each leading to it", async () => {
    open();
    const picture = await screen.findByRole("list", { name: "Para hangi hesapta" });
    expect(within(picture).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      `/hesaplar/${CASH}`,
      `/hesaplar/${EURO}`,
      `/hesaplar/${CARD}`,
    ]);
    expect(screen.getByText(/^Her tel 500\sTL\./)).toHaveTextContent("Altın teller kenarda, kesikliler borç.");
  });

  it("tells beside the list which card is to be paid first and what the money is kept in", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "Önce ödenecek" })).toBeVisible();
    expect(within(beside()).getByText(/^en az 1\.800\sTL$/)).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Paranız ne olarak duruyor" })).toBeVisible();
  });

  it("says of a statement past its day that no document shows it paid", async () => {
    const cards = NOW.cards.map((card) => ({ ...card, due: "2026-11-10" }));
    server.use(http.get("/api/feed/now", () => HttpResponse.json({ ...NOW, cards })));
    open();
    expect(await screen.findByRole("heading", { name: "Önce ödenecek" })).toBeVisible();
    expect(within(beside()).getByText("son günü geçti, ödemesi belgelerde yok")).toBeVisible();
  });

  it("is quiet when no statement waits to be paid", async () => {
    server.use(http.get("/api/feed/now", () => HttpResponse.json({ ...NOW, cards: [] })));
    open();
    expect(await screen.findByText("Ödenecek ekstre yok.")).toBeVisible();
  });

  it("says the rates it counted with by their days", async () => {
    open();
    const day = HOLDINGS.holdings.find((one) => one.amount.currency === "EUR")?.rate_day;
    expect(day).toBe("2026-10-30");
    expect(await screen.findByText(/^Kurlar 30 Ekim’de 1 € 36,50 TL\./)).toBeVisible();
  });

  it("tells the money whose way in no document shows", async () => {
    server.use(
      http.get("/api/accounts", () =>
        HttpResponse.json({
          ...ACCOUNTS,
          untold: [{ account: { id: CASH, label: "TEB Vadesiz TL 123456789" }, value: tl(120000), day: "2026-11-04" }],
        }),
      ),
    );
    open();
    expect(await screen.findByRole("heading", { name: /^Nereden geldiği belli olmayan para.*−1\.200\sTL$/ })).toBeVisible();
    expect(screen.getByText(/^TEB Vadesiz TL •6789 hesabından, belgelerde görünenden 1\.200\sTL fazla çıktı\./)).toBeVisible();
  });

  it("shows several accounts together with the way to their movements", async () => {
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "Birkaç hesabı birlikte görmek" }));
    const bar = screen.getByRole("region", { name: "Birlikte görülecek hesaplar" });
    expect(bar).toHaveTextContent("Birlikte görmek istediğiniz hesapları işaretleyin.");
    const boxes = screen.getAllByRole("checkbox");
    await user.click(boxes[0]!);
    await user.click(boxes[2]!);
    expect(bar).toHaveTextContent(/2 hesapta toplam 19\.500\sTL\. Kasım’da 0\sTL girdi, 1\.500\sTL çıktı\./);
    expect(within(bar).getByRole("link", { name: "Hareketlerini göster" })).toHaveAttribute(
      "href",
      `/islemler?account=${CASH}&account=${EURO}`,
    );
    await user.click(within(bar).getByRole("button", { name: "Bitti" }));
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("says what to do while there is no account", async () => {
    server.use(http.get("/api/accounts", () => HttpResponse.json({ ...ACCOUNTS, groups: [], closed: [] })));
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Henüz hesap yok." })).toBeVisible();
    expect(screen.getByRole("button", { name: "Belge ekle" })).toBeVisible();
  });

  it("keeps the older interface's addresses: a row open on the page, and the money's way between the accounts", async () => {
    const { location, unmount } = open(`/hesaplar/${CASH}?satir=abc`);
    await waitFor(() => expect(location()).toBe(`/islemler?account=${CASH}&satir=abc`));
    unmount();
    open("/hesaplar?bolum=akis");
    expect(await screen.findByRole("heading", { level: 1, name: "Paranın hesaplar arasındaki yolu" })).toBeVisible();
  });
});

describe("Hesaplar: one account", () => {
  it("opens beside the list, its line marked", async () => {
    const { user, location } = open();
    await user.click(await screen.findByRole("link", { name: /^Örnek Vadesiz TL/ }));
    expect(location()).toBe(`/hesaplar/${CASH}`);
    expect(await within(beside()).findByRole("heading", { level: 2, name: "Örnek Vadesiz TL" })).toBeVisible();
    expect(await within(beside()).findByText(/^Vadesiz hesap, Örnek Bank\. 4 Kasım bakiyesi\.$/)).toBeVisible();
    expect(screen.getByRole("region", { name: "Hesaplar" }).querySelector("a[aria-current]")).toHaveTextContent(
      "Örnek Vadesiz TL",
    );
  });

  it("is a page of its own on a phone, with the way back", async () => {
    stubWindow(390, 800);
    open(`/hesaplar/${CASH}`);
    expect(await screen.findByRole("heading", { level: 1, name: "Örnek Vadesiz TL" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Hesaplar" })).toHaveAttribute("href", "/hesaplar");
    expect(screen.queryByRole("heading", { name: /Günlük hesaplar/ })).not.toBeInTheDocument();
  });

  it("tells its last movements, what runs through it and what the bank charged", async () => {
    const { user } = open(`/hesaplar/${CASH}`);
    const all = await screen.findByRole("link", { name: "Hepsini göster" });
    expect(all).toHaveAttribute("href", `/islemler?account=${CASH}`);
    expect(screen.getByRole("link", { name: "Ev kirası" })).toHaveAttribute(
      "href",
      `/islemler?account=${CASH}&satir=c7c7c7c7c7c7c7c7c7c7`,
    );
    await user.click(screen.getByText("Buradan giden 1 düzenli ödeme"));
    await user.click(screen.getByText(/^Faiz ve ücretler 113\sTL$/));
    expect(screen.getByRole("link", { name: "EFT ücreti" })).toHaveAttribute(
      "href",
      expect.stringContaining("kind=interest_fee"),
    );
    expect(screen.getByRole("heading", { name: "Son on iki ayda 1 gün eksideydi" })).toBeVisible();
  });

  it("tells until when a card is to be paid, how full it is and how its statements were paid", async () => {
    open(`/hesaplar/${CARD}`);
    expect(await screen.findByRole("heading", { name: "Son gün 25 Kasım Çarşamba" })).toBeVisible();
    expect(screen.getByText(/^28 Ekim ekstresi 9\.000,00\sTL, en az 1\.800,00\sTL\. 2\.000,00\sTL ödediniz\./)).toBeVisible();
    // What is owed and the instalments to come: 7.000 + 7.500 of 50.000.
    expect(screen.getByRole("heading", { name: "Limitin %29’u dolu" })).toBeVisible();
    expect(screen.getByRole("heading", { name: /^Gelecek taksitler 7\.500\sTL$/ })).toBeVisible();
    expect(screen.getByText("6 taksitten 3 tanesi kaldı, Ocak’ta bitiyor")).toBeVisible();
    expect(screen.getByRole("link", { name: "En azı ödendi" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Tamamı ödendi" })).toBeVisible();
  });

  it("says that a card owes the user, and that a paid one is paid", async () => {
    const card = CARD_PAGE.card!;
    const credited = { ...card.statement!, total: tl(-125000), debt: tl(0), credit: tl(375000), paid: tl(250000) };
    shows(CARD, { ...CARD_PAGE, card: { ...card, statement: credited, installments: [], schedule: [], left: tl(0) } });
    const { unmount } = open(`/hesaplar/${CARD}`);
    expect(await screen.findByRole("heading", { name: "Kartta alacağınız var" })).toBeVisible();
    expect(screen.getByText(/ekstresi 1\.250,00\sTL alacakla kapandı\. Ödediğiniz, borçtan fazla\./)).toBeVisible();
    expect(screen.getByRole("heading", { name: /^Limiti 50\.000\sTL, hepsi boş$/ })).toBeVisible();
    unmount();
    shows(CARD, { ...CARD_PAGE, card: { ...card, statement: { ...card.statement!, debt: tl(0) } } });
    open(`/hesaplar/${CARD}`);
    expect(await screen.findByRole("heading", { name: "Ekstresi ödendi" })).toBeVisible();
  });

  it("says that a payment after the next cut is for the statement that has not come", async () => {
    const card = CARD_PAGE.card!;
    const early = { ...card.statement!, debt: tl(0), paid: tl(1300000), ahead: tl(400000) };
    shows(CARD, { ...CARD_PAGE, card: { ...card, statement: early } });
    open(`/hesaplar/${CARD}`);
    expect(await screen.findByRole("heading", { name: "Ekstresi ödendi" })).toBeVisible();
    expect(
      screen.getByText(/Sonradan ödediğiniz 4\.000,00\sTL, henüz gelmeyen 28 Kasım ekstresi için sayıldı\./),
    ).toBeVisible();
  });

  it("tells what a currency is worth and with which rate, and what gold brought", async () => {
    const { unmount } = open(`/hesaplar/${EURO}`);
    expect(await screen.findByRole("heading", { name: /^Bugün 18\.500\sTL eder$/ })).toBeVisible();
    expect(screen.getByText(/^1 € 37,00 TL \(belgedeki 31 Ekim kuru\)\. Kaça aldığınız/)).toBeVisible();
    unmount();
    const holding = FX_PAGE.holding!;
    shows(EURO, {
      ...FX_PAGE,
      holding: { ...holding, amount: { minor: 250, currency: "GR" }, cost: tl(2000000), gain: tl(-150000) },
    });
    open(`/hesaplar/${EURO}`);
    expect(await screen.findByRole("heading", { name: /^Aldığınızdan 1\.500\sTL az ediyor$/ })).toBeVisible();
  });

  it("tells what a deposit earns a day, or that its documents do not tell", async () => {
    const deposit = { principal: tl(5000000), rate: null, maturity: null, interest: null, note: "" };
    shows(CASH, accountPage({ overdraft: null, deposit: { ...deposit, daily: tl(3345), yearly: 0.244 } }));
    const { unmount } = open(`/hesaplar/${CASH}`);
    expect(await screen.findByRole("heading", { name: /^Günde yaklaşık 33\sTL kazanıyor$/ })).toBeVisible();
    expect(screen.getByText(/^Yılda %24, vergisi düşülmüş\./)).toBeVisible();
    unmount();
    shows(CASH, accountPage({ overdraft: null, deposit: { ...deposit, daily: null, yearly: null } }));
    open(`/hesaplar/${CASH}`);
    expect(await screen.findByRole("heading", { name: "Ne kazandığı belgelerinden anlaşılmıyor" })).toBeVisible();
  });

  it("draws the balance of its last days and says how low it went", async () => {
    const curve = Array.from({ length: 10 }, (_, i) => ({
      day: `2026-11-${String(i + 1).padStart(2, "0")}`,
      balance: tl(i === 4 ? -50000 : 200000),
      certainty: "confirmed" as const,
    }));
    shows(CASH, accountPage({ curve }));
    open(`/hesaplar/${CASH}`);
    expect(await screen.findByRole("heading", { name: /^10 günde en azı −500\sTL$/ })).toBeVisible();
    expect(screen.getByRole("img", { name: /^1 Kasım ile 10 Kasım arasında gün sonu bakiyesi/ })).toBeVisible();
  });

  it("asks for the document that is late or missing", async () => {
    const cash = accountPage().account;
    const freshness = { ...cash.freshness!, late: true, missing: ["2026-07"], note: "son ekstre 28.09.2026" };
    shows(CASH, accountPage({ account: { ...cash, freshness } }));
    open(`/hesaplar/${CASH}`);
    expect(await screen.findByText("Beklenen belgesi gecikti")).toBeVisible();
    expect(screen.getByText(/^Temmuz 2026 için belgesi yok;/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Belge ekle" })).toBeVisible();
  });

  it("says that there is no such account", async () => {
    server.use(
      http.get("/api/accounts/:id", () => HttpResponse.json({ code: "not_found", title: "Bulunamadı" }, { status: 404 })),
    );
    open("/hesaplar/yok");
    expect(await screen.findByText("Böyle bir hesap yok.")).toBeVisible();
  });
});

describe("Hesaplar: what the user says of an account", () => {
  it("takes a new name and gives the old one back", async () => {
    const sent: unknown[] = [];
    server.use(
      http.put("/api/accounts/:id/alias", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ account: { id: CASH, label: "Maaş" }, alias: "Maaş" });
      }),
    );
    const { user } = open(`/hesaplar/${CASH}`);
    await user.click(await screen.findByRole("button", { name: "Örnek Vadesiz TL için" }));
    await user.click(screen.getByRole("button", { name: "Adını değiştir" }));
    const name = screen.getByLabelText("Hesabın adı");
    expect(name).toHaveFocus();
    await user.clear(name);
    await user.type(name, "Maaş{Enter}");
    expect(await screen.findByText("Adı “Maaş” oldu.", { selector: "section span" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(sent).toEqual([{ alias: "Maaş" }, { alias: "" }]));
  });

  it("keeps a name the service refused in the form, to be changed", async () => {
    const refused = "Bu ad başka bir hesapta kullanılıyor.";
    server.use(
      http.put("/api/accounts/:id/alias", () =>
        HttpResponse.json({ code: "alias_refused", title: refused }, { status: 400 }),
      ),
    );
    const { user } = open(`/hesaplar/${CASH}`);
    await user.click(await screen.findByRole("button", { name: "Örnek Vadesiz TL için" }));
    await user.click(screen.getByRole("button", { name: "Adını değiştir" }));
    const name = screen.getByLabelText("Hesabın adı");
    await user.clear(name);
    await user.type(name, "Maaş{Enter}");
    expect(await screen.findByText(new RegExp(refused), { selector: "section span" })).toBeVisible();
    expect(screen.getByLabelText("Hesabın adı")).toHaveValue("Maaş");
  });

  it("closes the account on a day and takes the mark back", async () => {
    const sent: unknown[] = [];
    server.use(
      http.put("/api/accounts/:id/closed", async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ account: { id: CASH, label: "Örnek Vadesiz TL" }, closed_on: "2026-11-10" });
      }),
      http.delete("/api/accounts/:id/closed", () => {
        sent.push("yeniden");
        return HttpResponse.json({ account: { id: CASH, label: "Örnek Vadesiz TL" }, closed_on: null });
      }),
    );
    const { user } = open(`/hesaplar/${CASH}`);
    await user.click(await screen.findByRole("button", { name: "Örnek Vadesiz TL için" }));
    await user.click(screen.getByRole("button", { name: "Bu hesap kapandı" }));
    const day = screen.getByLabelText("Hangi gün kapandı?");
    expect(day).toHaveValue("2026-11-15"); // the service's day, not the computer's
    await user.clear(day);
    await user.type(day, "2026-11-10");
    await user.click(screen.getByRole("button", { name: "Kapandı" }));
    expect(
      await screen.findByText("Örnek Vadesiz TL kapandı. Toplamlardan çıktı, yeni belgesi beklenmez.", {
        selector: "section span",
      }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(sent).toEqual([{ day: "2026-11-10" }, "yeniden"]));
  });

  it("says in the form why the service refused the day", async () => {
    const refused = "Hesabın 04.11.2026 tarihli bir hareketi var; kapanış günü ondan önce olamaz.";
    server.use(
      http.put("/api/accounts/:id/closed", () =>
        HttpResponse.json({ code: "closing_refused", title: refused }, { status: 400 }),
      ),
    );
    const { user } = open(`/hesaplar/${CASH}`);
    await user.click(await screen.findByRole("button", { name: "Örnek Vadesiz TL için" }));
    await user.click(screen.getByRole("button", { name: "Bu hesap kapandı" }));
    await user.click(screen.getByRole("button", { name: "Kapandı" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(refused);
    expect(screen.getByLabelText("Hangi gün kapandı?")).toBeInvalid();
  });
});
