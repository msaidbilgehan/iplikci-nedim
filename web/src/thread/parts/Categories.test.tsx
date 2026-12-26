import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";

import { renderScreen } from "../../test/render";
import { CATEGORY_RULES, MONTH_ENDS, server } from "../../test/server";
import { Categories } from "./Categories";

const names = (): (string | null)[] => screen.getAllByRole("button").map((button) => button.textContent);

describe("Categories", () => {
  it("shows its buttons once their order is known, and never moves one", async () => {
    let answer = (): void => undefined;
    server.use(
      http.get("/api/month-end", async () => {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
        return HttpResponse.json(MONTH_ENDS);
      }),
    );
    renderScreen(<Categories label="Örnek Market ne sayılsın?" onPick={vi.fn()} />);
    await new Promise((resolve) => setTimeout(resolve, 60)); // the rules have come, the months have not
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    answer();
    await screen.findByRole("group", { name: "Örnek Market ne sayılsın?" });
    const first = names();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(names()).toEqual(first);
  });

  it("offers them in the rule file's order when the months cannot be told", async () => {
    server.use(http.get("/api/month-end", () => HttpResponse.json({ code: "busy", title: "Meşgul." }, { status: 503 })));
    renderScreen(<Categories label="Ne sayılsın?" onPick={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByRole("button").length).toBeGreaterThan(0), { timeout: 8000 });
    const order = CATEGORY_RULES.categories.map((category) => category.name);
    const shown = names().map((name) => order.indexOf(name ?? ""));
    expect(shown).toEqual([...shown].sort((a, b) => a - b));
  }, 12_000);
});
