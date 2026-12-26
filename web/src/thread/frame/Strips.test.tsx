import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, it } from "vitest";

import { readLook, saveLook } from "../../lib/preferences";
import { renderScreen } from "../../test/render";
import { server, SETUP } from "../../test/server";
import Today from "../today/Today";
import { Strips } from "./Strips";

/** The setup with documents in the archive, or on the first day. */
const setup = (hasPapers: boolean) =>
  http.get("/api/setup", () =>
    HttpResponse.json({
      ...SETUP,
      steps: SETUP.steps.map((step) => (step.step === "documents" ? { ...step, done: hasPapers } : step)),
    }),
  );

const renewed = () => screen.queryByRole("region", { name: "Arayüz yenilendi." });

afterEach(() => localStorage.clear());

describe("the strip that says the interface is new", () => {
  it("stands until it is read, and never again in this browser", async () => {
    server.use(setup(true));
    const { unmount } = renderScreen(<Strips />);
    expect(await screen.findByRole("region", { name: "Arayüz yenilendi." })).toHaveTextContent(
      "Öncekine Ayarlar’dan istediğiniz an dönebilirsiniz.",
    );
    expect(screen.getByRole("link", { name: "Ayarlar’dan" })).toHaveAttribute("href", "/ayarlar?acik=arayuz");
    await userEvent.setup().click(screen.getByRole("button", { name: "Tamam" }));
    expect(renewed()).not.toBeInTheDocument();
    unmount();
    renderScreen(<Strips />);
    expect(renewed()).not.toBeInTheDocument();
    expect(readLook()).toBe("thread");
  });

  it("is not for a browser that has chosen", () => {
    server.use(setup(true));
    saveLook("thread");
    renderScreen(<Strips />);
    expect(renewed()).not.toBeInTheDocument();
  });

  it("is not for whoever begins with this interface, on the first day or after it", async () => {
    server.use(setup(false));
    const { client } = renderScreen(
      <>
        <Strips />
        <Today />
      </>,
    );
    await screen.findByRole("heading", { level: 1, name: /İpin ucunu verin/ });
    expect(renewed()).not.toBeInTheDocument();
    server.use(setup(true)); // the first document came
    await client.refetchQueries();
    await waitFor(() => expect(screen.queryByRole("heading", { name: /İpin ucunu verin/ })).not.toBeInTheDocument());
    expect(renewed()).not.toBeInTheDocument();
  });
});
