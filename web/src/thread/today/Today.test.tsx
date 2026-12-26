import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import {
  inHand,
  OWN_RULES,
  question,
  REFUND_TAG,
  RULE_CHANGE,
  server,
  settings,
  SETUP,
  tl,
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
      expect(sent.map((one) => one.body)).toContainEqual({ action: "write", content: OWN_RULES.content }),
    );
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
