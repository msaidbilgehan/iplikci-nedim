import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import { renderScreen } from "../../test/render";
import { BOX, server } from "../../test/server";
import { leadOf } from "./leads";
import News from "./News";

/** The box as the service keeps it: everything up to a notification seen is seen. */
function serve(): number[] {
  const seen: number[] = [];
  server.use(
    http.get("/api/accounts", () => HttpResponse.json({ groups: [], closed: [], today: "2026-11-02" })),
    http.get("/api/notifications", () => {
      const upTo = seen.at(-1) ?? 0;
      const items = BOX.items.map((item) => ({ ...item, read: item.read || item.id <= upTo }));
      return HttpResponse.json({ ...BOX, items, unread: items.filter((item) => !item.read).length });
    }),
    http.post("/api/notifications/read", async ({ request }) => {
      seen.push(((await request.json()) as { up_to: number }).up_to);
      return HttpResponse.json({ marked: 2 });
    }),
  );
  return seen;
}

describe("Haberler", () => {
  it("tells the news day by day, each leading to what it is about", async () => {
    serve();
    renderScreen(<News />);
    expect(await screen.findByRole("heading", { level: 1, name: "2 yeni haber" })).toBeInTheDocument();
    const today = await screen.findByRole("region", { name: "Bugün" });
    expect(within(today).getByRole("link", { name: "Son ödeme yaklaşıyor" })).toHaveAttribute("href", "/takvim");
    expect(within(today).getByText(/3 gün sonra \(05\.11\.2026\)/)).toBeInTheDocument();
    const before = screen.getByRole("region", { name: "Dün" });
    expect(within(before).getByRole("link", { name: "Ay kapandı" })).toHaveAttribute("href", "/ay-sonu/2026-10");
  });

  it("is seen after a moment, and what was new keeps its mark until the page is left", async () => {
    const seen = serve();
    renderScreen(<News />);
    expect(await screen.findAllByText("yeni")).toHaveLength(2);
    await waitFor(() => expect(seen).toEqual([12]));
    expect(screen.getAllByText("yeni")).toHaveLength(2);
    expect(screen.getByRole("heading", { level: 1, name: "2 yeni haber" })).toBeInTheDocument();
  });

  it("says what comes here while there is nothing yet", async () => {
    server.use(http.get("/api/notifications", () => HttpResponse.json({ items: [], unread: 0, next: null })));
    renderScreen(<News />);
    expect(await screen.findByRole("heading", { level: 1, name: "Henüz haber yok" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ne zaman haber verilsin?" })).toHaveAttribute(
      "href",
      "/ayarlar?acik=uyari",
    );
  });
});

describe("leadOf", () => {
  it.each([
    ["document.unreadable", "abc", "/belgeler/abc"],
    ["parser.format_alarm", "abc", "/belgeler/abc"],
    ["evidence.unmatched", "fp-1", "/islemler?satir=fp-1"],
    ["balance.forecast_negative", "", "/"],
    ["backup.failed", "", "/ayarlar?acik=yedek"],
    ["test", "", null],
    ["transaction.large", "", null], // many at once: a digest names no row
  ])("%s about %s leads to %s", (kind, target, to) => {
    expect(leadOf({ kind, target })).toBe(to);
  });
});
