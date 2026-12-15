import { chromium } from "playwright-core";
import { PNG } from "pngjs";
import assert from "node:assert/strict";
import { server, listen } from "../scripts/static.mjs";
let revision = "";
const s = server("test", () => revision),
  url = "http://127.0.0.1:" + (await listen(s, 0));
const browser = await chromium.launch({
  channel: process.env.BROWSER || "chrome",
  headless: true,
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  const external = [],
    errors = [];
  ctx.on("request", (r) => {
    if (
      (!r.url().startsWith(url) &&
        !r.url().startsWith("blob:") &&
        !r.url().startsWith("data:")) ||
      r.method() !== "GET"
    )
      external.push(r.url());
  });
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async (opts) => {
      if (opts.audio) throw Error("audio requested");
      if (location.search) throw new DOMException("Denied", "NotAllowedError");
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 480;
      const g = c.getContext("2d");
      g.fillStyle = "#00ff00";
      setInterval(() => g.fillRect(0, 0, 640, 480), 50);
      return c.captureStream(20);
    };
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto(url);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await ctx.setOffline(true);
  await page.reload();
  const png = new PNG({ width: 90, height: 120 });
  for (let i = 0; i < png.data.length; i += 4)
    png.data.set([255, 0, 255, 255], i);
  await page.locator("[type=file]").setInputFiles(
    ["pink.png", "bad.heic", "second.png"].map((name) => ({
      name,
      mimeType: "image/png",
      buffer: name === "bad.heic" ? Buffer.from("bad") : PNG.sync.write(png),
    })),
  );
  await page.getByText(/Could not import/).waitFor();
  await click("pink.png");
  await click("2× digital zoom");
  assert.deepEqual(
    await page.locator("video").evaluate((v) => {
      const m = new DOMMatrix(getComputedStyle(v).transform);
      return [m.a, m.d];
    }),
    [2, 2],
  );
  await click("1× digital zoom");
  await click("Camera controls");
  await click("Grid");
  await page.locator(".grid").waitFor();
  await click("Close controls");
  for (const [width, height] of [
    [844, 390],
    [375, 620],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const inside = await page.evaluate(() =>
      [".frame", ".shutter", ".opacity", ".rail", ".modes", ".lenses"].every(
        (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.left >= 0 &&
            r.top >= 0 &&
            r.right <= innerWidth + 0.1 &&
            r.bottom <= innerHeight + 0.1
          );
        },
      ),
    );
    assert(inside, "Camera controls fit " + width + "×" + height);
  }
  await page.getByLabel("Opacity").fill("100");
  await click("Lock");
  await page.waitForFunction(
    () =>
      document.querySelector(".overlay")?.naturalWidth &&
      getComputedStyle(document.querySelector(".overlay")).opacity === "1",
  );
  await page.evaluate(() =>
    document
      .querySelector("video")
      .srcObject.getVideoTracks()[0]
      .dispatchEvent(new Event("ended")),
  );
  await page.getByText(/Camera interrupted/).waitFor();
  await click("Reconnect camera");
  await page.getByLabel("Timer").selectOption("3");
  await click("Capture");
  await click("Cancel countdown");
  await page.getByLabel("Timer").selectOption("0");
  await click("Capture");
  await page.waitForTimeout(430);
  await click("Capture");
  await page.getByText("Saved to gallery").waitFor();
  await click("Gallery");
  await page.getByText("pink.png · 2").waitFor();
  await page.getByRole("button", { name: "Select photo" }).first().click();
  await page.getByRole("button", { name: "Select photo" }).last().click();
  await page.getByText("Share / save (2)").waitFor();
  await click("Clear");
  await click("Compare");
  await click("Reveal");
  await page.getByLabel("Reveal position").fill("28");
  await click("Side by side");
  await page.locator("summary").click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("details button").first().click(),
  ]);
  const chunks = [];
  for await (const chunk of await download.createReadStream())
    chunks.push(chunk);
  assert.deepEqual(
    await page.evaluate(
      async (bytes) => {
        const img = await createImageBitmap(new Blob([new Uint8Array(bytes)])),
          c = new OffscreenCanvas(img.width, img.height).getContext("2d");
        c.drawImage(img, 0, 0);
        const data = c.getImageData(0, 0, img.width, img.height).data;
        for (let i = 0; i < data.length; i += 4)
          if (data[i] > 10 || data[i + 1] < 245 || data[i + 2] > 10)
            throw Error("Dirty pixel " + i);
        return [img.width, img.height];
      },
      Array.from(Buffer.concat(chunks)),
    ),
    [360, 480],
  );
  console.log(
    "Offline import, rapid shots, comparison and clean export passed",
  );
  await click("Camera");
  await click("Cutout");
  await page.getByText(/No person detected/).waitFor();
  console.log("Offline model ran on solid image");
  await click("References");
  await page.locator("[type=file]").setInputFiles("tests/astronaut.png");
  await click("astronaut.png");
  for (const mode of ["Cutout", "Outline"]) {
    await click(mode);
    await page.waitForFunction(
      (mode) =>
        Array.from(document.querySelectorAll("button")).some(
          (b) =>
            b.textContent === mode && b.getAttribute("aria-pressed") === "true",
        ),
      mode,
    );
    await page.waitForFunction(async () => {
      const img = document.querySelector(".overlay");
      await img.decode();
      const c = new OffscreenCanvas(
        img.naturalWidth,
        img.naturalHeight,
      ).getContext("2d");
      c.drawImage(img, 0, 0);
      const a = c.getImageData(0, 0, img.naturalWidth, img.naturalHeight).data;
      return (
        a.some((x, i) => i % 4 === 3 && x === 0) &&
        a.some((x, i) => i % 4 === 3 && x === 255)
      );
    });
  }
  console.log("Offline NASA portrait cutout and outline passed");
  await click("References");
  await click("pink.png");
  await ctx.setOffline(false);
  revision = "\n// updated";
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await Promise.all([page.waitForEvent("load"), click("Apply update")]);
  await click("Gallery");
  await page.getByText("pink.png · 2").waitFor();
  await click("References");
  await click("pink.png");
  assert.equal(await page.getByLabel("Opacity").inputValue(), "100");
  assert.equal(
    await page.getByLabel("Lock", { exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  await click("References");
  await click("Take reference");
  await click("Save reference");
  await page.getByText("Reference saved").waitFor();
  assert.equal(
    await page.evaluate(async () => {
      for (const name of await caches.keys())
        for (const r of await (await caches.open(name)).keys())
          if (
            !/\.(js|png|css|html|txt|wasm|tflite|webmanifest)$/.test(
              new URL(r.url).pathname,
            )
          )
            return false;
      return true;
    }),
    true,
  );
  await page.goto(url + "/?deny");
  await click("Camera");
  await page.getByText(/Camera denied/).waitFor();

  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log("Update persistence, denial and local-only requests passed");
} finally {
  await browser.close();
  s.close();
}
