import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { renderScreen } from "../../test/render";
import { AddedLater, type LaterAccount } from "./AddedLater";

const PAGE = { screen: "month", id: "2026-10", query: {} } as const;

function later(label: string, waiting_for: string, to_fetch = false): LaterAccount {
  return { account: { id: label, label }, waiting_for, to_fetch };
}
const CARD = later("Örnek Kart •1234", "19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek");
const OTHER = later("Örnek Kart •5678", "25–31 Ekim harcamaları 24 Kasım kesimli ekstreyle eklenecek");

describe("AddedLater", () => {
  it("says the month is over and what one account's next document adds in a sentence", () => {
    const { container } = renderScreen(<AddedLater month="2026-10" link={PAGE} accounts={[CARD]} />);
    expect(container).toHaveTextContent(
      /^Ekim 2026 bitti\. Örnek Kart •1234: 19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek\.$/,
    );
    expect(screen.getByRole("link", { name: "Ekim 2026" })).toHaveAttribute("href", "/ay-sonu/2026-10");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("lists more than one account, and says when the figures beside it will change much", () => {
    renderScreen(<AddedLater month="2026-10" link={PAGE} accounts={[CARD, OTHER]} much />);
    expect(screen.getByText(/bitti\./)).toHaveTextContent(
      "Ekim 2026 bitti. 2 hesabın kalan günleri sonraki belgeleriyle eklenecek. Rakamlar bu belgelerle daha artacak.",
    );
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Örnek Kart •1234: 19–31 Ekim harcamaları 18 Kasım kesimli ekstreyle eklenecek.",
      "Örnek Kart •5678: 25–31 Ekim harcamaları 24 Kasım kesimli ekstreyle eklenecek.",
    ]);
    expect(screen.queryByRole("link", { name: "Belge ekle" })).not.toBeInTheDocument(); // nothing to do yet
  });

  it("counts the accounts when they are many, and lists them only when asked", async () => {
    // On the first days of a month every account of the month before is still to come.
    const many = Array.from({ length: 6 }, (_, i) =>
      later(`Örnek Hesap ${i + 1}`, "23–31 Ekim hareketleri hesap dökümüyle eklenecek", true),
    );
    renderScreen(<AddedLater month="2026-10" link={PAGE} accounts={many} />);
    expect(screen.getByText(/bitti\./)).toHaveTextContent(
      "Ekim 2026 bitti. 6 hesabın kalan günleri sonraki belgeleriyle eklenecek.",
    );
    expect(screen.getByText("6 hesabın belgesini bankadan indirip gönderin.")).toBeInTheDocument();
    const first = screen.getByText("Örnek Hesap 1");
    expect(first).not.toBeVisible();
    await userEvent.click(screen.getByText("Hesap hesap göster"));
    expect(first).toBeVisible();
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(6);
  });

  it("asks for a document that is there and that nothing brings by itself", () => {
    renderScreen(<AddedLater month="2026-10" link={PAGE} accounts={[{ ...CARD, to_fetch: true }, OTHER]} />);
    expect(screen.getByText("Belgesini bankadan indirip gönderin.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Belge ekle" })).toHaveAttribute("href", "/belge-ekle");
  });
});
