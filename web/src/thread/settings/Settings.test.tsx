import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertRule, NotifyPreferences, NotifySettings } from "../../api/types";
import { openLook } from "../../lib/preferences";
import { stubWindow } from "../../test/media";
import { renderScreen } from "../../test/render";
import { ALERT_RULES, CATEGORY_RULES, notifySettings, server, settings, systemStatus } from "../../test/server";
import { Message } from "../parts/message";
import Settings from "./Settings";

// Choosing the other interface loads the page afresh, which a test's window cannot (lib/preferences.test.ts has it).
vi.mock(import("../../lib/preferences"), async (original) => ({ ...(await original()), openLook: vi.fn() }));

beforeEach(() => stubWindow(1440, 900));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const READY = notifySettings({ channel: "telegram", on: true, ready: true, stage: "ready", note: "" });

const open = (path = "/ayarlar") => ({
  user: userEvent.setup(),
  ...renderScreen(
    <>
      <Settings />
      <Message />
    </>,
    { path },
  ),
});
const line = (name: RegExp) => screen.findByRole("button", { name });

/** The notification settings as each change leaves them, and every change sent. */
function serveChannels(start: NotifySettings = READY): NotifyPreferences[] {
  const sent: NotifyPreferences[] = [];
  let now = start;
  server.use(
    http.get("/api/notify/settings", () => HttpResponse.json(now)),
    http.put("/api/notify/settings", async ({ request }) => {
      const next = (await request.json()) as NotifyPreferences;
      sent.push(next);
      now = {
        ...now,
        quiet_hours: next.quiet_hours,
        detail: next.detail,
        channels: now.channels.map((one) => ({
          ...one,
          on: one.channel === "in_app" || next.channels.includes(one.channel),
        })),
      };
      return HttpResponse.json(now);
    }),
  );
  return sent;
}

/** The alert rules as each change leaves them, and every list sent. */
function serveAlerts(): AlertRule[][] {
  const sent: AlertRule[][] = [];
  let now = ALERT_RULES;
  server.use(
    http.get("/api/rules/alerts", () => HttpResponse.json(now)),
    http.put("/api/rules/alerts", async ({ request }) => {
      const { rules } = (await request.json()) as { rules: AlertRule[] };
      sent.push(rules);
      now = { ...now, rules };
      return HttpResponse.json(now);
    }),
  );
  return sent;
}

describe("Ayarlar", () => {
  it("says on every line how it is set", async () => {
    server.use(
      http.get("/api/settings", () => HttpResponse.json(settings({ names: ["ÖRNEK KİŞİ"] }))),
      http.get("/api/rules/categories", () =>
        HttpResponse.json({ ...CATEGORY_RULES, places: [{ merchant: "Örnek Market", category: "Market" }] }),
      ),
    );
    open();
    expect(await line(/^Adınız ÖRNEK KİŞİ$/)).toHaveAttribute("aria-expanded", "false");
    expect(await line(/^Kurallar 1 yer için siz söylediniz$/)).toBeInTheDocument();
    expect(await line(/^Başka bilgisayar Yalnız bu bilgisayarda$/)).toBeInTheDocument();
    expect(await line(/^Claude Hafızasında 2 not$/)).toBeInTheDocument();
    expect(await line(/^Güncelleme 0\.10\.0, yenisi çıkınca kendisi kurulur$/)).toBeInTheDocument();
    expect(await line(/^Enflasyon Harcamalarınız enflasyondan arındırılmıyor$/)).toBeInTheDocument();
  });

  it("goes back to the older interface with the button in sight", async () => {
    const { user } = open();
    await user.click(await line(/^Eski arayüze dön$/));
    expect(openLook).toHaveBeenCalledWith("classic");
  });

  it("opens one line at a time in its place, and the address keeps which", async () => {
    const { user, location } = open();
    await user.click(await line(/^Görünüm/));
    expect(location()).toBe("/ayarlar?acik=gorunum");
    expect(screen.getByRole("radio", { name: "Koyu" })).toBeInTheDocument();
    await user.click(await line(/^Kurallar/));
    expect(location()).toBe("/ayarlar?acik=kurallar");
    expect(screen.queryByRole("radio", { name: "Koyu" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Kurallar sayfasını aç" })).toHaveAttribute("href", "/kurallar");
    await user.click(await line(/^Kurallar/));
    expect(location()).toBe("/ayarlar");
  });

  it("opens the line a link names", async () => {
    open("/ayarlar?acik=yedek");
    expect(await line(/^Yedek/)).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByLabelText("Günlük yedekler kaç gün saklansın")).toBeInTheDocument();
  });

  it("says beside the button for a new backup why the last one cannot be put back", async () => {
    const status = systemStatus();
    const backup = { ...status.backup, rehearsal_ok: false, rehearsal_problems: ["iplikci.db değişmiş"] };
    server.use(http.get("/api/system", () => HttpResponse.json({ ...status, backup })));
    open("/ayarlar?acik=yedek");
    const trouble = await screen.findByRole("alert");
    expect(within(trouble).getByText("Son yedek geri yüklenemiyor")).toBeInTheDocument();
    expect(within(trouble).getByText("iplikci.db değişmiş")).toBeInTheDocument();
  });

  it("changes the colours the pages open in", async () => {
    const { user } = open("/ayarlar?acik=gorunum");
    await user.click(await screen.findByRole("radio", { name: "Koyu" }));
    expect(await line(/^Görünüm Hep koyu$/)).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("dark");
    await user.click(screen.getByRole("radio", { name: "Bilgisayar nasılsa" }));
  });
});

describe("where notifications go", () => {
  it("writes every choice at once, with all the others", async () => {
    const sent = serveChannels();
    const { user } = open("/ayarlar?acik=bildirim");
    await user.click(await screen.findByRole("switch", { name: "Telegram’dan yolla" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ quiet_hours: "23:00-08:00", detail: READY.detail, channels: ["desktop"] });
    expect(await line(/^Bildirimler Masaüstü, 23\.00 – 08\.00 arası sessiz$/)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: /^Geceleri sessiz olsun/ }));
    await waitFor(() => expect(sent[1]?.quiet_hours).toBe(""));
    expect(sent[1]?.channels).toEqual(["desktop"]);
  });

  it("writes the quiet hours when a field is left, and not while start and end are the same", async () => {
    const sent = serveChannels();
    const { user } = open("/ayarlar?acik=bildirim");
    const from = await screen.findByLabelText("Başlangıç");
    await user.clear(from);
    await user.type(from, "08:00");
    await user.tab();
    expect(from).toBeInvalid();
    expect(from).toHaveAccessibleDescription("Başlangıçla bitiş aynı olamaz.");
    expect(sent).toEqual([]);
    await user.clear(from);
    await user.type(from, "22:30");
    await user.tab();
    await waitFor(() => expect(sent.map((one) => one.quiet_hours)).toEqual(["22:30-08:00"]));
    // The next field keeps the focus while the first one is written.
    expect(screen.getByLabelText("Bitiş")).toHaveFocus();
    expect(from).toHaveValue("22:30");
  });

  it("leads to Telegram's own line while it is not set up", async () => {
    serveChannels(notifySettings({ channel: "telegram", on: true, ready: false, stage: "no_bot", note: "Bot yok." }));
    open("/ayarlar?acik=bildirim");
    expect(await screen.findByRole("link", { name: "Telegram’ı kur" })).toHaveAttribute(
      "href",
      "/ayarlar?acik=telegram",
    );
    expect(screen.queryByRole("switch", { name: /Telegram/ })).not.toBeInTheDocument();
  });

  it("brings the line a link on the page names into view, with the focus on it", async () => {
    serveChannels(notifySettings({ channel: "telegram", on: true, ready: false, stage: "no_bot", note: "Bot yok." }));
    const shown = vi.fn();
    vi.stubGlobal("HTMLElement", HTMLElement);
    HTMLElement.prototype.scrollIntoView = shown;
    const { user } = open("/ayarlar?acik=bildirim");
    await user.click(await screen.findByRole("link", { name: "Telegram’ı kur" }));
    const opened = await line(/^Telegram/);
    await waitFor(() => expect(opened).toHaveFocus());
    expect(shown.mock.contexts.at(-1)).toBe(opened.closest("li"));
    shown.mockClear();
    await user.click(await line(/^Görünüm/)); // pressed itself, it is in view
    expect(shown).not.toHaveBeenCalled();
  });

  it("sends a trial and says what kept it", async () => {
    serveChannels();
    server.use(
      http.post("/api/notify/test", () =>
        HttpResponse.json({ type: "x", title: "Bildirim merkezi kapalı.", status: 409, code: "x" }, { status: 409 }),
      ),
    );
    const { user } = open("/ayarlar?acik=bildirim");
    const tries = await screen.findAllByRole("button", { name: "Dene" });
    await user.click(tries[0] as HTMLElement);
    expect(await screen.findByRole("alert")).toHaveTextContent("Bildirim merkezi kapalı.");
  });
});

describe("when a notification comes", () => {
  it("says of each alert what makes it speak, and turns it on and off where it stands", async () => {
    const sent = serveAlerts();
    const { user } = open("/ayarlar?acik=uyari");
    const list = await screen.findByRole("list", { name: "Ne zaman haber verilsin" });
    expect(list).toHaveTextContent(
      "Son ödemeye 3 günKart, kredi ya da kira gibi bir ödemenin günü yaklaşınca, en çok 3 gün kala",
    );
    expect(list).toHaveTextContent(/büyük bir harcama olunca, en az 7\.500,00.TL, yalnız Telegram, gece de gelir/);
    await user.click(within(list).getByRole("switch", { name: /^Ay kapandı/ }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.map((rule) => rule.enabled)).toEqual([true, true, true]);
    expect(await line(/^Ne zaman haber verilsin 3 durumda$/)).toBeInTheDocument();
  });

  it("takes an alert away at once and brings it back to its place", async () => {
    const sent = serveAlerts();
    const { user } = open("/ayarlar?acik=uyari");
    await user.click(await screen.findByRole("button", { name: "Büyük harcama: değiştir ya da kaldır" }));
    await user.click(await screen.findByRole("button", { name: "Kaldır" }));
    const message = await screen.findByRole("region", { name: "Yapılan" });
    expect(message).toHaveTextContent("“Büyük harcama” kalktı.");
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]?.map((rule) => rule.name)).toEqual(["Son ödemeye 3 gün", "Ay kapandı"]);
    expect(sent[1]).toEqual(ALERT_RULES.rules);
  });

  it("offers the way back also when the line was closed before the service answered", async () => {
    let rules = [...ALERT_RULES.rules];
    server.use(
      http.get("/api/rules/alerts", () => HttpResponse.json({ ...ALERT_RULES, rules })),
      http.put("/api/rules/alerts", async ({ request }) => {
        const next = (await request.json()) as { rules: typeof rules };
        await new Promise((resolve) => setTimeout(resolve, 80));
        rules = next.rules;
        return HttpResponse.json({ ...ALERT_RULES, rules });
      }),
    );
    const { user } = open("/ayarlar?acik=uyari");
    await user.click(await screen.findByRole("button", { name: "Büyük harcama: değiştir ya da kaldır" }));
    await user.click(await screen.findByRole("button", { name: "Kaldır" }));
    await user.click(await line(/^Görünüm/)); // the next thing, at once
    const message = await screen.findByRole("region", { name: "Yapılan" });
    expect(message).toHaveTextContent(/Büyük harcama/);
    expect(within(message).getByRole("button", { name: "Geri al" })).toBeVisible();
  });

  it("brings one back among the alerts there are now, not among those it knew", async () => {
    const sent = serveAlerts();
    const { user } = open("/ayarlar?acik=uyari");
    await user.click(await screen.findByRole("button", { name: "Büyük harcama: değiştir ya da kaldır" }));
    await user.click(await screen.findByRole("button", { name: "Kaldır" }));
    const message = await screen.findByRole("region", { name: "Yapılan" });
    const other = { ...ALERT_RULES.rules[0]!, name: "Claude’un eklediği" }; // written meanwhile
    server.use(http.get("/api/rules/alerts", () => HttpResponse.json({ ...ALERT_RULES, rules: [...sent[0]!, other] })));
    await user.click(within(message).getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.map((rule) => rule.name)).toEqual([
      "Son ödemeye 3 gün",
      "Büyük harcama",
      "Ay kapandı",
      "Claude’un eklediği",
    ]);
  });

  it("changes an alert in its place, and gives the focus back when a new one is given up", async () => {
    const sent = serveAlerts();
    const { user } = open("/ayarlar?acik=uyari");
    await user.click(await screen.findByRole("button", { name: "Büyük harcama: değiştir ya da kaldır" }));
    await user.click(await screen.findByRole("button", { name: "Değiştir" }));
    const name = await screen.findByLabelText("Ad");
    await user.clear(name);
    await user.type(name, "Büyük alışveriş");
    await user.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(sent[0]?.[1]?.name).toBe("Büyük alışveriş"));
    const add = await screen.findByRole("button", { name: "Yeni uyarı" });
    await user.click(add);
    await user.click(await screen.findByRole("button", { name: "Vazgeç" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Yeni uyarı" })).toHaveFocus());
  });
});
