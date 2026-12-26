import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppProviders } from "../../components/AppProviders";
import { stubWindow } from "../../test/media";
import { server } from "../../test/server";
import { routes } from "../routes";

beforeEach(() => stubWindow(1440, 900));
afterEach(() => vi.unstubAllGlobals());

const ITEM = { name: "a.pdf", source: "a.pdf", action: "processed", label: "", reason: "", document: null };

/** The whole interface at an address, and how many files the service was sent. */
function open(address: string): { sent: () => number } {
  let sent = 0;
  server.use(
    http.post("/api/uploads", () => {
      sent += 1;
      return HttpResponse.json({ batch: "0123456789abcdef", status: "eklendi", name: "a.pdf", reason: "" });
    }),
    http.post("/api/inbox/plan", () =>
      HttpResponse.json({ plan_id: "p1", changes: 1, by_action: {}, counts: { processed: 1 }, items: [ITEM], awaited: [] }),
    ),
  );
  const router = createMemoryRouter(routes, { initialEntries: [address] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AppProviders view="simple">
        <RouterProvider router={router} />
      </AppProviders>
    </QueryClientProvider>,
  );
  return { sent: () => sent };
}

const files = { files: [new File(["x"], "a.pdf")], items: [], types: ["Files"] };

describe("files dropped on the window", () => {
  it("are asked about in the sheet, wherever they fall", async () => {
    const { sent } = open("/abonelikler");
    const place = await screen.findByRole("main");
    fireEvent.dragOver(place, { dataTransfer: files });
    expect(document.querySelector(".drop-here")).toBeInTheDocument();
    fireEvent.drop(place, { dataTransfer: files });
    expect(await screen.findByRole("dialog", { name: "Bunlar eklenecek" })).toBeVisible();
    expect(sent()).toBe(1);
    expect(document.querySelector(".drop-here")).not.toBeInTheDocument();
  });

  it("are left to a box of the page's own", async () => {
    const { sent } = open("/kurulum?adim=documents");
    const [input] = await screen.findAllByLabelText(/Dosya/, { selector: "input" }, { timeout: 10_000 });
    const box = input!.parentElement!;
    fireEvent.dragOver(box, { dataTransfer: files });
    expect(document.querySelector(".drop-here")).not.toBeInTheDocument();
    fireEvent.drop(box, { dataTransfer: files });
    await waitFor(() => expect(sent()).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(sent()).toBe(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  }, 15_000);
});
