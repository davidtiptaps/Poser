import "fake-indexeddb/auto";
import Dexie from "dexie";
import { test, expect, vi } from "vitest";
import { crop, transform, edges, move, frame } from "../src/images";
import {
  initial,
  database,
  db,
  removeRef,
  saveShot,
  type Shot,
  type Ref,
} from "../src/db";
import { gate, tilt } from "../src/camera";
import { choose, ports, config, verify } from "../scripts/ports.mjs";
test("crop works in both orientations with zoom", () => {
  expect(crop(640, 480, 0.75, 1)).toEqual([140, 0, 360, 480]);
  expect(crop(480, 640, 2, 2)).toEqual([120, 260, 240, 120]);
});
test("relative drag, lock, rotation and flip", () => {
  const a = [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ],
    b = [
      { x: 50, y: -50 },
      { x: 50, y: 150 },
    ];
  const p = move(initial, a, b, 100, 100);
  expect(p.scale).toBe(2);
  expect(p.angle).toBeCloseTo(Math.PI / 2);
  expect(move({ ...p, locked: true }, a, b, 100, 100).angle).toBe(p.angle);
  expect(move(initial, [a[0]], [a[1]], 200, 100).x).toBe(0.5);
  expect(transform({ ...p, flip: true })).toContain("scale(-2,2)");
  expect(tilt(90, 0, 90)).toBeCloseTo(0);
});
test("selfie reverses only source before drawing", async () => {
  const ctx = {
    translate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    canvas: { width: 0, height: 0, toBlob: (f: Function) => f(new Blob()) },
  };
  vi.stubGlobal("document", {
    createElement: () => Object.assign(ctx.canvas, { getContext: () => ctx }),
  });
  const v = {
    readyState: 2,
    videoWidth: 400,
    videoHeight: 300,
  } as HTMLVideoElement;
  await frame(v, 1, 1, true);
  expect(ctx.translate).toHaveBeenCalledWith(300, 0);
  expect(ctx.scale).toHaveBeenCalledWith(-1, 1);
  expect(ctx.drawImage).toHaveBeenCalledWith(
    v,
    50,
    0,
    300,
    300,
    0,
    0,
    300,
    300,
  );
  vi.unstubAllGlobals();
});
test("edges include border, exclude interior and background", () => {
  const mask = new Float32Array(9).fill(1);
  expect(edges(mask, 3, 3, 4)).toBe(false);
  expect(edges(mask, 3, 3, 0)).toBe(true);
  mask[1] = 0;
  expect(edges(mask, 3, 3, 4)).toBe(true);
  expect(edges(mask, 3, 3, 1)).toBe(false);
});
test("countdown rejects duplicates and cancels", () => {
  vi.stubGlobal("window", globalThis);
  vi.useFakeTimers();
  const g = gate(),
    f = vi.fn(),
    start = () => g.start(3, vi.fn(), f);
  start();
  expect(start()).toBe(false);
  g.cancel();
  vi.runAllTimers();
  expect(f).not.toHaveBeenCalled();
  start();
  vi.runAllTimers();
  expect(f).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test("upgrade preserves original and pose", async () => {
  const old = new Dexie("upgrade");
  old.version(1).stores({ refs: "id,time", shots: "id,ref,time" });
  await old.table("refs").add({ id: "a", blob: "original", pose: { x: 0.4 } });
  old.close();
  const d = database("upgrade");
  expect(await d.refs.get("a")).toMatchObject({
    preview: "original",
    tags: [],
    pose: { x: 0.4, locked: false },
  });
  await d.delete();
});
test("atomic link protection and failed write retry", async () => {
  const s = { id: "a", ref: "r" } as Shot;
  await expect(saveShot(s)).rejects.toThrow("Missing");
  await db.refs.add({ id: "r" } as Ref);
  const write = vi
    .spyOn(db.shots, "put")
    .mockRejectedValueOnce(new DOMException("Full", "QuotaExceededError"));
  await expect(saveShot(s)).rejects.toThrow("Full");
  expect(await db.shots.count()).toBe(0);
  write.mockRestore();
  await saveShot(s);
  await expect(removeRef("r")).rejects.toThrow("Keep");
  await db.shots.clear();
  await removeRef("r");
  expect(await db.refs.count()).toBe(0);
});
test("nested routes, local conflicts and range exhaustion", async () => {
  const taken = ports(
    JSON.stringify({
      Services: {
        svc: {
          TCP: { 7443: {} },
          Web: { "test:7444": { Proxy: "http://127.0.0.1:7790" } },
        },
      },
    }),
  );
  const probe = async (n: number) => {
    if (n === 7445) throw Object.assign(Error(), { code: "EADDRINUSE" });
  };
  expect(await choose(7443, taken, probe)).toBe(7446);
  expect(await choose(7790, taken, probe)).toBe(7791);
  await expect(choose(7999, new Set([7999]), probe)).rejects.toThrow();
  for (const x of ["null", "[]", "bad", '{"error":"offline"}'])
    expect(() => config(x)).toThrow();
});
test("reuse only exact private route", () => {
  const c = {
    host: "test",
    local: 7790,
    https: 7443,
    id: "uuid",
    app: "poser",
  };
  const status = {
    TCP: { 7443: { HTTPS: true } },
    Web: {
      "test:7443": { Handlers: { "/": { Proxy: "http://127.0.0.1:7790" } } },
    },
  };
  verify(c, status, "test");
  expect(() => verify(c, status, "new")).toThrow();
  expect(() =>
    verify(c, { ...status, AllowFunnel: { "test:7443": true } }, "test"),
  ).toThrow();
  expect(() => verify({ ...c, local: 7791 }, status, "test")).toThrow();
});
