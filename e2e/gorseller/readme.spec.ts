// The README's pictures, made again from the demo data folder (../gorseller.config.ts, `npm run gorseller`): each page
// once its data has loaded, in the light theme unless its name says otherwise. The moving ones are recorded with
// Chrome's own screencast, a frame each time the page changes, and turned into GIFs by ffmpeg from the moment the page
// is drawn; Playwright's video recorder would need an ffmpeg of its own. A recording shows no mouse pointer, so they
// draw one. The first day is photographed on a service of its own on a new, empty data folder. Only the demo's fake
// documents are shown, and no page with a token or a folder's path. The pictures go to docs/gorseller/ at the repo's
// root (IPLIKCI_GORSELLER names another folder); the frames stay in a temporary folder.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";

import { loginLink, startOwnService } from "../ownService";
import { BASE_URL, STATE, STATE_DIR } from "../service";

const OUT = resolve(process.env.IPLIKCI_GORSELLER ?? join(import.meta.dirname, "..", "..", "docs", "gorseller"));
const DESKTOP = { width: 1280, height: 800 };
const KB = 1024;
const MB = 1024 * KB;
const PNG_LIMIT = 450 * KB; // a picture in the README loads at once
const ROOM = 20; // around a part photographed alone
const LOADS = { timeout: 30_000 }; // the first page of a run may wait for the service's first analysis

// As the config's own `use`, for the browsers a picture opens itself (the first day, the dark theme, a recording).
const BROWSER: BrowserContextOptions = {
  baseURL: BASE_URL,
  storageState: STATE,
  locale: "tr-TR",
  timezoneId: "Europe/Istanbul",
  viewport: DESKTOP,
  deviceScaleFactor: 2,
  colorScheme: "light",
};

let scratch = ""; // the recordings' frames, outside the repo

test.beforeAll(() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    throw new Error("ffmpeg was not found on PATH: it turns the recordings into GIFs (macOS: brew install ffmpeg)");
  }
  mkdirSync(OUT, { recursive: true });
  scratch = mkdtempSync(join(tmpdir(), "iplikci-gorseller-"));
});

test.afterAll(() => {
  if (scratch) {
    rmSync(scratch, { recursive: true, force: true });
  }
});

// --- waiting for a screen -------------------------------------------------------------------------------------------

/** Nothing loading, nothing failed, and the typeface and the images in view drawn. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByRole("status").filter({ hasText: "Yükleniyor…" })).toHaveCount(0, LOADS);
  await expect(page.getByText("Yüklenemedi")).toHaveCount(0);
  await expect(page.getByText("Oturum kapandı")).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const shown = [...document.images].filter((image) => image.getBoundingClientRect().top < window.innerHeight);
    await Promise.all(shown.map((image) => image.decode().catch(() => undefined)));
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

/** A page with its first sentence said and everything on it drawn. */
async function opened(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible(LOADS);
  await settled(page);
}

// --- pictures -------------------------------------------------------------------------------------------------------

/** The PNG without its ancillary chunks (text, times, EXIF, colour profiles): the pixels and nothing else. */
function bare(png: Buffer): Buffer {
  const kept = [png.subarray(0, 8)];
  for (let at = 8; at < png.length; ) {
    const type = png.toString("latin1", at + 4, at + 8);
    const end = at + 12 + png.readUInt32BE(at);
    if (/^[A-Z]/.test(type) || type === "tRNS") {
      kept.push(png.subarray(at, end)); // the critical ones: IHDR, PLTE, IDAT, IEND
    }
    at = end;
  }
  return Buffer.concat(kept);
}

function save(name: string, png: Buffer): void {
  const kept = bare(png);
  expect(kept.length, `${name}: ${Math.round(kept.length / KB)} KB`).toBeLessThanOrEqual(PNG_LIMIT);
  writeFileSync(join(OUT, name), kept);
}

/** The window as it is; or a part of the page alone, with a little room around it. */
async function photograph(page: Page, name: string, part?: Locator): Promise<void> {
  const box = await part?.boundingBox();
  const clip = box
    ? { x: Math.max(0, box.x - ROOM), y: box.y - ROOM, width: box.width + 2 * ROOM, height: box.height + 2 * ROOM }
    : undefined;
  save(name, await page.screenshot({ animations: "disabled", clip }));
}

// --- moving pictures ------------------------------------------------------------------------------------------------

interface Frame {
  file: string;
  at: number; // when Chrome drew it, in seconds by the clock
}

interface Recording {
  context: BrowserContext;
  page: Page;
  folder: string;
  frames: Frame[];
  stop: () => Promise<void>;
}

/** A mouse pointer drawn on the page, as recordings show none: a dark dot in a white ring, smaller while pressed. */
function drawPointer(): void {
  const draw = (): void => {
    const size = 22;
    const dot = document.createElement("div");
    dot.setAttribute("aria-hidden", "true");
    Object.assign(dot.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: `${size}px`,
      height: `${size}px`,
      boxSizing: "border-box",
      borderRadius: "50%",
      background: "rgba(24, 24, 27, 0.82)",
      border: "3px solid #fff",
      boxShadow: "0 1px 6px rgba(0, 0, 0, 0.45)",
      pointerEvents: "none",
      zIndex: "2147483647",
      display: "none",
    });
    let x = 0;
    let y = 0;
    let pressed = false;
    const place = (): void => {
      dot.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px) scale(${pressed ? 0.7 : 1})`;
    };
    const follow = (event: MouseEvent): void => {
      x = event.clientX;
      y = event.clientY;
      dot.style.display = "block";
      place();
    };
    const press = (down: boolean) => (): void => {
      pressed = down;
      place();
    };
    window.addEventListener("mousemove", follow, true);
    window.addEventListener("mousedown", press(true), true);
    window.addEventListener("mouseup", press(false), true);
    document.body.append(dot);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", draw);
  } else {
    draw();
  }
}

/** A page whose every change Chrome hands over as a frame, kept as a JPEG with the time it was drawn. */
async function record(browser: Browser): Promise<Recording> {
  const context = await browser.newContext({ ...BROWSER, deviceScaleFactor: 1 });
  await context.addInitScript(drawPointer);
  const page = await context.newPage();
  const folder = mkdtempSync(join(scratch, "kayit-"));
  const drawn: Frame[] = [];
  const cdp = await context.newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = join(folder, `${String(drawn.length).padStart(5, "0")}.jpg`);
    writeFileSync(file, Buffer.from(data, "base64"));
    drawn.push({ file, at: metadata.timestamp ?? Date.now() / 1000 });
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => undefined); // the next frame waits for it
  });
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 92,
    maxWidth: DESKTOP.width,
    maxHeight: DESKTOP.height,
  });
  const stop = async (): Promise<void> => {
    await cdp.send("Page.stopScreencast").catch(() => undefined);
    await context.close();
  };
  return { context, page, folder, frames: drawn, stop };
}

/** Now, in the frames' time. */
const now = (): number => Date.now() / 1000;

/**
 * The recording from `from` to now as a GIF of the window's own size, where the strands stay apart, each frame shown as
 * long as the page kept it: each try a little lighter until the GIF is no larger than limit. The recording's browser is
 * closed.
 */
async function gif(recording: Recording, from: number, name: string, limit: number): Promise<void> {
  const to = now();
  await recording.page.waitForTimeout(200); // the last frame before `to` handed over
  await recording.stop();
  const all = recording.frames;
  const first = Math.max(
    all.findLastIndex((frame) => frame.at <= from),
    0,
  );
  const shown = all.slice(first).filter((frame) => frame.at < to);
  const last = shown.at(-1);
  if (last === undefined) {
    throw new Error(`${name}: Chrome handed over no frame`);
  }
  const lines = ["ffconcat version 1.0"];
  shown.forEach((frame, index) => {
    const length = (shown[index + 1]?.at ?? to) - Math.max(frame.at, from);
    lines.push(`file '${basename(frame.file)}'`, `duration ${Math.max(length, 0.001).toFixed(3)}`);
  });
  lines.push(`file '${basename(last.file)}'`); // the concat demuxer takes the last duration only from a file after it
  const list = join(recording.folder, "kareler.ffconcat");
  writeFileSync(list, `${lines.join("\n")}\n`);
  const out = join(OUT, name);
  for (const [fps, colors] of [
    [12, 160],
    [10, 128],
    [8, 96],
  ] as const) {
    const graph =
      `fps=${fps},split[a][b];` +
      `[a]palettegen=max_colors=${colors}:stats_mode=diff[p];` +
      "[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle";
    execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-i", list, "-vf", graph, "-loop", "0", out]);
    if (statSync(out).size <= limit) {
      return;
    }
  }
  throw new Error(`${name} is over ${limit / MB} MB even at 8 frames a second`);
}

/** The middle of what a locator shows, where the mouse goes. */
async function middle(part: Locator): Promise<{ x: number; y: number }> {
  const box = await part.boundingBox();
  if (box === null) {
    throw new Error(`${part.toString()} is not shown`);
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A click where the mouse is, held for a few frames: the pointer shrinks, so the click is seen. */
async function click(page: Page): Promise<void> {
  await page.mouse.down();
  await page.waitForTimeout(160);
  await page.mouse.up();
}

// --- the pictures ---------------------------------------------------------------------------------------------------

test("bugun.gif: ipin üstünde bir güne bakılır, bir şey almadan önce yetip yetmediği denenir", async ({ browser }) => {
  const recording = await record(browser);
  const { page } = recording;
  await opened(page, "/");
  // The day on the thread stands where its slider's value is: half a thumb in from either end.
  const slider = page.getByRole("slider");
  const box = await slider.boundingBox();
  const { value, max } = await slider.evaluate((input: HTMLInputElement) => ({
    value: Number(input.value),
    max: Number(input.max),
  }));
  const at = (day: number) => ({
    x: (box?.x ?? 0) + 14 + (((box?.width ?? 0) - 28) * day) / max,
    y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
  });
  const today = at(value);
  const later = at(Math.round(max * 0.86));
  await page.mouse.move(today.x + 160, today.y + 210);
  await settled(page);
  const from = now();
  await page.waitForTimeout(2200); // the sentence, and the thread it comes from
  await page.mouse.move(today.x, today.y, { steps: 18 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  await page.mouse.move(later.x, later.y, { steps: 45 });
  await page.waitForTimeout(1500); // what there will be on that day
  await page.mouse.up();
  const wish = await middle(page.getByRole("button", { name: "Bir şey alsam yeter mi?" }));
  await page.mouse.move(wish.x, wish.y, { steps: 22 });
  await page.waitForTimeout(300);
  await click(page);
  const form = page.getByRole("form", { name: "Bir şey alsam yeter mi?" });
  await expect(form).toBeVisible();
  await form.getByLabel("Kaç lira").focus();
  await page.waitForTimeout(500);
  await page.keyboard.type("60.000", { delay: 130 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Bunu alırsanız/);
  await page.waitForTimeout(2600);
  await gif(recording, from, "bugun.gif", 3 * MB);
});

test("arama.gif: Hareketler yazılanı anlar, bulunan hareket listenin yanında açılır", async ({ browser }) => {
  const recording = await record(browser);
  const { page } = recording;
  await opened(page, "/islemler");
  const box = await middle(page.getByRole("searchbox", { name: /Hareketlerde ara/ }));
  await page.mouse.move(box.x - 60, box.y + 260);
  await settled(page);
  const from = now();
  await page.waitForTimeout(900);
  await page.mouse.move(box.x, box.y, { steps: 18 });
  await click(page);
  await page.keyboard.type("ekim market", { delay: 120 });
  const list = page.getByRole("region", { name: "Bulunan hareketler" });
  await expect(list).toContainText("Ekim 2026 + “market”", LOADS);
  await settled(page);
  await page.waitForTimeout(1800); // how it was understood, and what the movements come to
  const line = await middle(list.getByRole("link").first());
  await page.mouse.move(line.x - 120, line.y, { steps: 22 });
  await page.waitForTimeout(300);
  await click(page);
  await expect(page).toHaveURL(/satir=/);
  await settled(page);
  await page.waitForTimeout(2600); // what it counts as and why, its line in the document, the ones before it
  await gif(recording, from, "arama.gif", 3 * MB);
});

for (const [name, address] of [
  ["aylar.png", "/ay-sonu/2026-10"],
  ["hesaplar.png", "/hesaplar"],
  ["duzenli.png", "/abonelikler"],
  ["belgeler.png", "/belgeler"],
] as const) {
  test(`${name}: ${address}`, async ({ page }) => {
    await opened(page, address);
    await photograph(page, name);
  });
}

test("koyu-tema.png: Bugün koyu temada", async ({ browser }) => {
  const context = await browser.newContext({ ...BROWSER, colorScheme: "dark" });
  const page = await context.newPage();
  await opened(page, "/");
  await photograph(page, "koyu-tema.png");
  await context.close();
});

test("ilk-gun.png: belge yokken tek bir iş vardır", async ({ browser }) => {
  const home = join(STATE_DIR, "gorseller-ilk-gun");
  const service = await startOwnService(home, join(STATE_DIR, "gorseller-ilk-gun.log"), 90_000);
  try {
    const context = await browser.newContext({
      ...BROWSER,
      baseURL: service.base,
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await opened(page, await loginLink(service.base));
    await photograph(page, "ilk-gun.png");
    await context.close();
  } finally {
    await service.stop();
    rmSync(home, { recursive: true, force: true });
  }
});

test("sorular.png: bitirilen bir abonelik yine para çekince sorulur", async ({ page }) => {
  await opened(page, "/");
  // The demo's Netflix is said to have ended in October; its payment of November is then one too many.
  const status = await page.evaluate(async () => {
    const answer = await fetch("/api/rules/categories", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Iplikci": "1" },
      body: JSON.stringify({ action: "ended", merchant: "Netflix", month: "2026-10" }),
    });
    return answer.status;
  });
  expect(status).toBe(200);
  await opened(page, "/");
  await page.getByRole("button", { name: /^Bitirdiğiniz Netflix yine para çekti/ }).click();
  await settled(page);
  await page.mouse.move(2, 2); // off the question, which darkens under it
  const asked = page.getByRole("region", { name: /^Sizden beklenen/ });
  await asked.scrollIntoViewIfNeeded();
  await photograph(page, "sorular.png", asked);
});
