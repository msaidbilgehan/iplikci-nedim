import { describe, expect, it } from "vitest";

import i18n from "../../i18n";
import type { Question, Questions } from "../../api/types";
import { ALERT_RULES, alertRule, notifySettings, systemStatus, UPDATE_CURRENT, UPDATE_FOUND } from "../../test/server";
import { alertsNow, backupNow, channelsNow, healthNow, mailNow, telegramNow, updateNow } from "./now";

const t = i18n.getFixedT("tr", "prefs");
const TODAY = "2026-11-02";
const system = systemStatus();
const mail = (own: Partial<typeof system.mail>) => ({ ...system, mail: { ...system.mail, ...own } });

describe("how a line of Ayarlar is set", () => {
  it("says since when the mail comes by itself, and when it stopped", () => {
    expect(mailNow(system, TODAY, t)).toBe("Kendiliğinden geliyor, son bakış 1 Kasım’da");
    expect(mailNow(mail({ last_run: "2026-11-02T07:32:00+00:00" }), TODAY, t)).toMatch(/son bakış bugün \d\d\.32’de$/);
    expect(mailNow(mail({ connector: "browser_bridge", last_run: "" }), TODAY, t)).toBe("Tarayıcı eklentisi bağlı");
    expect(mailNow(mail({ last_error: "Giriş reddedildi." }), TODAY, t)).toBe("Durdu, düzeltilmesi gerekiyor");
    expect(mailNow(mail({ configured: false }), TODAY, t)).toBe("Bağlı değil");
  });

  it("names the channels that can carry a notification, and the quiet hours", () => {
    const names: Record<string, string> = { desktop: "Masaüstü", telegram: "Telegram" };
    const nameOf = (channel: string) => names[channel] ?? channel;
    const ready = notifySettings({ channel: "telegram", on: true, ready: true, stage: "ready", note: "" });
    expect(channelsNow(ready, nameOf, t)).toBe("Masaüstü, Telegram, 23.00 – 08.00 arası sessiz");
    expect(channelsNow({ ...ready, quiet_hours: "" }, nameOf, t)).toBe("Masaüstü, Telegram");
    expect(channelsNow({ ...ready, channels: [], quiet_hours: "" }, nameOf, t)).toBe("Yalnız burada, çan simgesinde");
    expect(telegramNow(ready, t)).toBe("Haber veriyor, gönderdiğiniz belgeleri de alıyor");
  });

  it("counts the alerts that are on, with the right ending", () => {
    const some = (on: number) => ({
      ...ALERT_RULES,
      rules: Array.from({ length: 12 }, (_, i) => alertRule({ name: `uyarı ${i}`, enabled: i < on })),
    });
    expect(alertsNow(some(12), t)).toBe("12 durumda");
    expect(alertsNow(some(9), t)).toBe("12 durumdan 9’unda");
    expect(alertsNow(some(6), t)).toBe("12 durumdan 6’sında");
    expect(alertsNow(some(0), t)).toBe("Hiçbir durumda");
  });

  it("says what happens when a new version is out", () => {
    expect(updateNow(UPDATE_CURRENT, t)).toBe("0.10.0, yenisi çıkınca kendisi kurulur");
    expect(updateNow({ ...UPDATE_CURRENT, installation: "manual" }, t)).toBe("0.10.0, yenisi çıkınca haber verilir");
    expect(updateNow(UPDATE_FOUND, t)).toBe("0.10.0, 0.11.0 çıktı");
  });

  it("names the first thing that is not well, and otherwise for how long the program has been running", () => {
    const none: Questions = { items: [], refund_tag: "" };
    const stopped = (kind: NonNullable<Question["alert"]>["kind"]): Questions => ({
      ...none,
      items: [{ kind: "stopped", alert: { kind } } as Question],
    });
    expect(healthNow(system, none, TODAY, t)).toBe("Her şey yolunda, 1 gündür açık");
    expect(healthNow(system, none, "2026-11-01", t)).toBe("Her şey yolunda, bugün başladı");
    expect(healthNow(system, stopped("mail_stopped"), TODAY, t)).toBe("E-postaya bakılamıyor");
    expect(healthNow(system, stopped("backup_failed"), TODAY, t)).toBe("Yedeklerde bir sorun var");
    const alarm = { kind: "todo", todo: { kind: "format_alarm" } } as Question;
    expect(healthNow(system, { ...none, items: [alarm] }, TODAY, t)).toBe("Bir bankanın belgesi eksiksiz okunamıyor");
    expect(backupNow(system, TODAY, t)).toBe("Her gece alınıyor, sonuncusu 1 Kasım’da");
  });
});
