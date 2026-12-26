import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import {
  handMove,
  inHand,
  OWN_RULES,
  payday,
  question,
  REFUND_TAG,
  row,
  RULE_CHANGE,
  server,
  settings,
  SETUP,
  tl,
  todo,
} from "../../test/server";
import { Message } from "../parts/message";
import Today from "./Today";

/** The setup with documents in the archive, or on the first day. */
const setup = (hasPapers: boolean) =>
  http.get("/api/setup", () =>
    HttpResponse.json({
      ...SETUP,
      steps: SETUP.steps.map((step) => (step.step === "documents" ? { ...step, done: hasPapers } : step)),
    }),
  );

beforeEach(() => server.use(setup(true)));
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

const open = () =>
  renderScreen(
    <main id="main">
      <Today />
      <Message />
    </main>,
  );
/** The message says this now: the one before may still be there. */
const said = async (text: string | RegExp) => {
  await screen.findByText(text, { selector: ".message span" });
  return screen.getByRole("region", { name: "Yapılan" });
};
const headline = () => screen.findByRole("heading", { level: 1 });
const needs = () => screen.findByRole("region", { name: /Sizden beklenen/ });

/** What was sent to the service, each write's address and body in order. */
function record() {
  const sent: Array<{ path: string; body: unknown }> = [];
  const keep = async ({ request }: { request: Request }) => {
    sent.push({ path: new URL(request.url).pathname, body: await request.json() });
  };
  server.use(
    http.post("/api/todos/ignored", async (info) => {
      await keep(info);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put("/api/transactions/:fingerprint/annotation", async (info) => {
      await keep(info);
      return HttpResponse.json(null);
    }),
    http.put("/api/rules/categories", async (info) => {
      await keep(info);
      return HttpResponse.json({ ...RULE_CHANGE, saved: true });
    }),
  );
  return sent;
}

describe("Bugün", () => {
  it("says what is left when everything is paid, and until when", async () => {
    open();
    expect(await headline()).toHaveTextContent("Her şey ödenince 33.000 TL kalıyor.");
    expect(screen.getByText(/Sonraki gelire 16 gün var/)).toBeInTheDocument();
  });

  it("says on payday that the income is awaited", async () => {
    const income = handMove({ kind: "income", title: "Örnek İşveren A.Ş.", direction: "in", day: "2026-11-15" });
    server.use(http.get("/api/in-hand", () => HttpResponse.json(inHand({ income, last: "2026-11-15" }))));
    open();
    expect(await screen.findByText(/^Geliriniz bugün bekleniyor\./)).toBeInTheDocument();
  });

  it("says that no document tells what is in hand, instead of a sum, and still lists what is to be paid", async () => {
    server.use(http.get("/api/in-hand", () => HttpResponse.json(inHand({ is_known: false, now: tl(0), other: tl(0) }))));
    open();
    expect(await headline()).toHaveTextContent("Elinizde ne kadar olduğu belgelerde yok.");
    expect(screen.getByRole("button", { name: "Belge ekle" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /^Sonraki gelire kadar 1 ödeme/ })).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("lists what is late with the day it was awaited, and a part with what is asked in all", async () => {
    stubWindow(1280, 800);
    const late = handMove({ day: "2026-11-16", late: "2026-11-12" });
    const part = handMove({ day: "2026-11-18", title: "Örnek Kart •1234", whole: tl(2500000), minimum: tl(900000) });
    server.use(http.get("/api/in-hand", () => HttpResponse.json(inHand({ moves: [late, part] }))));
    open();
    const ahead = await screen.findByRole("region", { name: /^Sonraki gelire kadar 2 ödeme/ });
    expect(within(ahead).getByText("12 Kasım’da bekleniyordu")).toBeInTheDocument();
    expect(within(ahead).getByText("tamamı 25.000 TL")).toBeInTheDocument();
  });

  it("says what the cards will take, also when no account pays anything", async () => {
    stubWindow(1280, 800);
    const cards = { on_cards: { count: 11, amount: tl(250000) } };
    server.use(http.get("/api/in-hand", () => HttpResponse.json(inHand({ income: null, moves: [], ...cards }))));
    open();
    const none = await screen.findByRole("region", { name: "Önümüzdeki 30 günde hesabınızdan beklenen ödeme yok" });
    const said = "Bu günlerde kartlarınızdan 11 ödeme geçecek, 2.500 TL; ekstreleriyle ödenir.";
    expect(within(none).getByText(said)).toBeInTheDocument();
    expect(within(none).queryByText(/burada görünür/)).not.toBeInTheDocument();
  });

  it("tells a shortfall of the TL accounts with what to sell", async () => {
    server.use(
      http.get("/api/in-hand", () =>
        HttpResponse.json(
          inHand({
            short: {
              day: "2026-11-25",
              missing: tl(400000),
              sale: {
                account: { id: "euro", label: "Örnek Euro 900012345" },
                amount: { minor: 13000, currency: "EUR" },
                value: tl(480000),
              },
            },
          }),
        ),
      ),
    );
    open();
    expect(await screen.findByText("TL hesaplarınız 25 Kasım’da yetmiyor.")).toBeInTheDocument();
    expect(screen.getByText(/Örnek Euro •2345 hesabından 130 € bozdurursanız yeter/)).toBeInTheDocument();
  });

  it("counts the TL accounts alone when asked, and remembers it", async () => {
    const user = userEvent.setup();
    open();
    await headline();
    await user.click(screen.getByRole("button", { name: "Yalnız TL’ye bak" }));
    expect(await screen.findByRole("button", { name: "Dövizi ve yatırımları da say" })).toBeInTheDocument();
    expect(localStorage.getItem("iplikci.forecast")).toBe("tl");
  });

  it("tries a purchase: from the account now, with a card in the days after", async () => {
    const user = userEvent.setup();
    open();
    await headline();
    await user.click(screen.getByRole("button", { name: "Bir şey alsam yeter mi?" }));
    const wish = screen.getByRole("form", { name: "Bir şey alsam yeter mi?" });
    await user.type(within(wish).getByLabelText("Kaç lira"), "6.500");
    expect(await headline()).toHaveTextContent("Bunu alırsanız 26.500 TL kalıyor.");
    await user.selectOptions(await within(wish).findByLabelText("Nasıl"), "Kartla, 3 taksit");
    expect(within(wish).getByRole("status")).toHaveTextContent(/ilk taksit .*: 3 ay boyunca ayda 2.167 TL/);
    expect(await headline()).toHaveTextContent("Her şey ödenince 33.000 TL kalıyor.");
    await user.click(within(wish).getByRole("button", { name: "Vazgeç" }));
    expect(screen.getByRole("button", { name: "Bir şey alsam yeter mi?" })).toHaveFocus();
  });

  it("tells the income once on a phone's thread on payday, and takes today's payment off before it", async () => {
    stubWindow(390, 760);
    server.use(http.get("/api/in-hand", () => HttpResponse.json(payday(0))));
    const { container } = open();
    expect(await headline()).toHaveTextContent("Her şey ödenince 15.000 TL kalıyor.");
    const rows = [...container.querySelectorAll(".hang-rows > li")].map((row) => row.textContent);
    expect(rows).toEqual([
      expect.stringMatching(/^Bugün elinizde30\.000\sTL$/),
      expect.stringMatching(/^15 Kas, pazarÖrnek Ev Sahibi15\.000\sTL$/),
      expect.stringMatching(/^15 Kas, pazarÖrnek İşveren\+40\.000\sTL$/),
    ]);
  });

  it("says on a phone's thread, too, what is late", async () => {
    stubWindow(390, 760);
    const late = handMove({ day: "2026-11-16", late: "2026-11-12" });
    server.use(http.get("/api/in-hand", () => HttpResponse.json(inHand({ moves: [late] }))));
    open();
    expect(await screen.findByRole("link", { name: /^12 Kasım’da bekleniyordu\s*Örnek Ev Sahibi/ })).toBeInTheDocument();
  });

  it("shows on a phone what is to be paid on the thread, and leads to what waits", async () => {
    open();
    await headline();
    expect(screen.getByRole("link", { name: "4 şey sizi bekliyor" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Örnek Kart •1234/ })).toHaveAttribute("href", "/hesaplar/teb-1234");
  });

  it("lists on a wide window what is paid until the next income", async () => {
    stubWindow(1280, 800);
    open();
    const ahead = await screen.findByRole("region", { name: /^Sonraki gelire kadar 1 ödeme, 9\.000\sTL$/ });
    expect(within(ahead).getByText("en az 1.800 TL")).toBeInTheDocument();
    expect(within(ahead).getByRole("link", { name: "Örnek İşveren A.Ş." })).toHaveAttribute(
      "href",
      "/abonelikler?seri=fp-maas",
    );
  });

  it("asks for the name first while the program does not know it, and keeps the companies as they are", async () => {
    const saved: unknown[] = [];
    server.use(
      http.get("/api/questions", () =>
        HttpResponse.json({ items: [question({ key: "name", kind: "name" })], refund_tag: REFUND_TAG }),
      ),
      http.get("/api/settings", () => HttpResponse.json(settings({ business_names: ["ÖRNEK A.Ş."] }))),
      http.put("/api/settings/identity", async ({ request }) => {
        const body = (await request.json()) as { names: string[]; business_names: string[] };
        saved.push(body);
        return HttpResponse.json(settings(body));
      }),
    );
    const sent = record();
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: /^Adınızı bankalar nasıl yazıyor\?/ }));
    await user.type(screen.getByLabelText("Adınız ve soyadınız"), " ÖRNEK  KİŞİ ");
    await user.click(screen.getByRole("button", { name: "Kaydet" }));
    const message = await said(/^ÖRNEK KİŞİ kaydedildi\./);
    expect(screen.queryByRole("button", { name: /^Adınızı bankalar/ })).not.toBeInTheDocument();
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    expect(await screen.findByRole("button", { name: /^Adınızı bankalar/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(saved).toEqual([
        { names: ["ÖRNEK KİŞİ"], business_names: ["ÖRNEK A.Ş."] },
        { names: [], business_names: ["ÖRNEK A.Ş."] },
      ]),
    );
    expect(sent).toEqual([]); // the name itself settles it
  });

  it("keeps the name in its field when the service could not take it", async () => {
    server.use(
      http.get("/api/questions", () =>
        HttpResponse.json({ items: [question({ key: "name", kind: "name" })], refund_tag: REFUND_TAG }),
      ),
      http.put("/api/settings/identity", () =>
        HttpResponse.json({ code: "busy", title: "Servis meşgul." }, { status: 503 }),
      ),
    );
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: /^Adınızı bankalar nasıl yazıyor\?/ }));
    await user.type(screen.getByLabelText("Adınız ve soyadınız"), "Örnek Kişi");
    await waitFor(() => expect(screen.getByRole("button", { name: "Kaydet" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Kaydet" }));
    await said("Kaydedilemedi: Servis meşgul.");
    expect(screen.getByLabelText("Adınız ve soyadınız")).toHaveValue("Örnek Kişi");
  });

  it("begins with one thing to do while there is no document", async () => {
    server.use(setup(false));
    open();
    expect(await screen.findByRole("heading", { level: 1, name: /İpin ucunu verin/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Belge ekle" })).toBeInTheDocument();
  });
});

describe("what waits for the user", () => {
  it("is answered with one press, the next one opens, and the message takes it back", async () => {
    const sent = record();
    const user = userEvent.setup();
    open();
    const list = await needs();
    await user.click(within(list).getByRole("button", { name: /Örnek Kart •1234 için son gün yarın/ }));
    await user.click(within(list).getByRole("button", { name: "Ödedim" }));
    expect(within(list).queryByRole("button", { name: /için son gün/ })).not.toBeInTheDocument();
    const next = within(list).getByRole("button", { name: /Örnek Market iki kez çekmiş olabilir/ });
    expect(next).toHaveAttribute("aria-expanded", "true");
    expect(next).toHaveFocus();
    const message = await said(/^Örnek Kart •1234 ödendi sayıldı/);
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    expect(await within(list).findByRole("button", { name: /için son gün/ })).toBeInTheDocument();
    const keys = ["due:Örnek Kart •1234:2026-11-16"];
    await waitFor(() =>
      expect(sent.map((one) => one.body)).toEqual([
        { keys, ignored: true },
        { keys, ignored: false },
      ]),
    );
  });

  it("tags the payment a refund is asked for, so that it is asked about later", async () => {
    const sent = record();
    const user = userEvent.setup();
    open();
    const list = await needs();
    await user.click(within(list).getByRole("button", { name: /iki kez çekmiş olabilir/ }));
    await user.click(within(list).getByRole("button", { name: "Biri yanlış, iade isteyeceğim" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]).toEqual({ path: "/api/transactions/fp-2/annotation", body: { tags: [REFUND_TAG] } });
    expect(sent[1]?.body).toEqual({ keys: ["twice:fp-1+fp-2"], ignored: true });
  });

  it("learns what a place is from the kind chosen, and can forget it again", async () => {
    const sent = record();
    server.use(
      http.get("/api/rules/categories", () => HttpResponse.json(OWN_RULES)),
      http.post("/api/rules/categories/preview", () =>
        HttpResponse.json({ ...RULE_CHANGE, changed: 1, examples: [], saved: false }),
      ),
    );
    const user = userEvent.setup();
    open();
    const list = await needs();
    await user.click(within(list).getByRole("button", { name: /“Örnek Kafe” neydi/ }));
    const kinds = await within(list).findByRole("group", { name: "“Örnek Kafe” neydi?" });
    await user.click(within(kinds).getByRole("button", { name: "Kafe" }));
    const message = await said("Örnek Kafe artık hep “Kafe”.");
    expect(sent[0]?.body).toMatchObject({ action: "merchant", merchant: "Örnek Kafe", category: "Kafe" });
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(sent.at(-1)?.body).toBeDefined());
    await waitFor(() =>
      expect(sent.map((one) => one.body)).toContainEqual({
        action: "take_back",
        content: RULE_CHANGE.content,
        before: RULE_CHANGE.before,
      }),
    );
  });

  it("says what a card asks in all beside the part one usually pays, and that its day has passed", async () => {
    const due = handMove({
      day: "2026-11-15",
      late: "2026-11-13",
      kind: "card",
      title: "Örnek Kart •1234",
      amount: tl(1000000),
      whole: tl(2500000),
      minimum: tl(900000),
      asked: true,
    });
    server.use(
      http.get("/api/questions", () =>
        HttpResponse.json({ items: [question({ key: "due:x", kind: "due", due })], refund_tag: REFUND_TAG }),
      ),
    );
    open();
    const asked = await screen.findByRole("button", { name: /^Örnek Kart •1234 için son gün geçti: 13 Kasım/ });
    expect(asked).toHaveTextContent("25.000 TL, en az 9.000 TL");
    await userEvent.setup().click(asked);
    const answer = screen.getByText(/^Tamamı 25\.000,00\sTL, en azı 9\.000,00\sTL\./);
    expect(answer).toHaveTextContent(/Her zamanki gibi 10\.000,00\sTL ödeyeceğiniz sayıldı\./);
    expect(answer).toHaveTextContent("Son günü 13 Kasım’da geçti; belgelerde ödendiği görünmüyor.");
  });

  it("asks about a refund again from the day the wait began, when it is said to have come by mistake", async () => {
    const paid = row({ fingerprint: "fp-3", title: "Örnek Market", tags: ["ev", REFUND_TAG] });
    const back: unknown[] = [];
    server.use(
      http.get("/api/questions", () =>
        HttpResponse.json({
          items: [
            question({ key: "refund:fp-3:0", kind: "refund", rows: [paid], noted_at: "2026-10-28T09:00:00+00:00" }),
          ],
          refund_tag: REFUND_TAG,
        }),
      ),
      http.post("/api/transactions/take-back", async ({ request }) => {
        back.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const sent = record();
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: /^Örnek Market iadesi geldi mi\?/ }));
    await user.click(screen.getByRole("button", { name: "Geldi" }));
    const message = await said("İade tamam sayıldı.");
    expect(sent[0]?.body).toEqual({ tags: ["ev"] });
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    await waitFor(() =>
      expect(back).toEqual([
        {
          rows: [
            {
              fingerprint: "fp-3",
              category: null,
              tags: ["ev", REFUND_TAG],
              updated_at: "2026-10-28T09:00:00+00:00",
            },
          ],
        },
      ]),
    );
  });

  it("leaves the question opened meanwhile open when an answer's work is done", async () => {
    let answer = (): void => undefined;
    server.use(
      http.post("/api/todos/ignored", async () => {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    open();
    const list = await needs();
    await user.click(within(list).getByRole("button", { name: /için son gün/ }));
    await user.click(within(list).getByRole("button", { name: "Ödedim" }));
    const others = within(list).getAllByRole("button", { expanded: false });
    const last = others.at(-1)!;
    await user.click(last);
    expect(last).toHaveAttribute("aria-expanded", "true");
    answer();
    await said(/ödendi sayıldı/);
    expect(last).toHaveAttribute("aria-expanded", "true");
  });

  it("undoes nothing by half: a question that cannot be asked again keeps what was done for it", async () => {
    const done: string[] = [];
    let isAway = false;
    server.use(
      http.get("/api/questions", () =>
        HttpResponse.json({
          items: [question({ key: "uncategorized:ORNEK", kind: "todo", todo: todo({ key: "uncategorized:ORNEK" }) })],
          refund_tag: REFUND_TAG,
        }),
      ),
      http.post("/api/rules/categories/preview", () => HttpResponse.json({ ...RULE_CHANGE, changed: 1, examples: [] })),
      http.put("/api/rules/categories", async ({ request }) => {
        done.push(((await request.json()) as { action: string }).action);
        return HttpResponse.json({ ...RULE_CHANGE, saved: true });
      }),
      http.post("/api/todos/ignored", () =>
        isAway
          ? HttpResponse.json({ code: "busy", title: "Servis meşgul." }, { status: 503 })
          : new HttpResponse(null, { status: 204 }),
      ),
    );
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole("button", { name: /neydi\?/ }));
    await user.click(within(await screen.findByRole("group", { name: /neydi\?/ })).getAllByRole("button")[0]!);
    const message = await said(/artık hep/);
    isAway = true;
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    await said("Geri alınamadı: Servis meşgul.");
    expect(done).toEqual(["merchant"]); // the rule stands, as the message says
  });

  it("says when what was done cannot be taken back", async () => {
    record();
    const user = userEvent.setup();
    open();
    const list = await needs();
    await user.click(within(list).getByRole("button", { name: /için son gün/ }));
    await user.click(within(list).getByRole("button", { name: "Ödedim" }));
    const message = await said(/ödendi sayıldı/);
    server.use(
      http.post("/api/todos/ignored", () => HttpResponse.json({ code: "busy", title: "Servis meşgul." }, { status: 503 })),
    );
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    await said("Geri alınamadı: Servis meşgul.");
  });

  it("puts an answer the service refuses back on the list and says why", async () => {
    server.use(
      http.post("/api/todos/ignored", () => HttpResponse.json({ code: "busy", title: "Servis meşgul." }, { status: 503 })),
    );
    const user = userEvent.setup();
    open();
    const list = await needs();
    await user.click(within(list).getByRole("button", { name: /için son gün/ }));
    await user.click(within(list).getByRole("button", { name: "Ödedim" }));
    await said("Kaydedilemedi: Servis meşgul.");
    expect(within(list).getByRole("button", { name: /için son gün/ })).toBeInTheDocument();
  });
});
