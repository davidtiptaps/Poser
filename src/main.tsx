import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLiveQuery } from "dexie-react-hooks";
import { useRegisterSW } from "virtual:pwa-register/react";
import {
  Aperture,
  Images,
  Camera,
  Grid3X3,
  RefreshCw,
  ChevronUp,
  Timer,
  Blend,
  X,
  Image as ImageIcon,
  Minus,
  Lock,
  Unlock,
  FlipHorizontal,
  EyeOff,
  RotateCw,
} from "lucide-react";
import { version } from "../package.json";
import { db, initial, saveShot, type Pose, type Ref, type Shot } from "./db";
import {
  encode,
  frame,
  reference,
  resize,
  segment,
  transform,
  move,
  type Point,
} from "./images";
import { gate, tilt, useCamera } from "./camera";
import { useVoice } from "./voice";
import { Gallery, Pic, Export } from "./gallery";
import { Library } from "./library";
import "./style.css";
import "./camera.css";

function App() {
  const refs =
    useLiveQuery(() => db.refs.orderBy("time").reverse().toArray(), []) ?? [];
  const shots =
    useLiveQuery(() => db.shots.orderBy("time").reverse().toArray(), []) ?? [];
  const [expanded, expand] = useState(false);
  const [unsaved, hold] = useState<Ref>(),
    [page, go] = useState("References"),
    [ref, select] = useState<Ref>(),
    [p, setPose] = useState(initial),
    [msg, report] = useState(""),
    [usage, space] = useState("");
  const [front, switchSide] = useState(false),
    [mirror, reflect] = useState(true),
    [zoom, magnify] = useState(1),
    [ratio, aspect] = useState("3:4"),
    [grid, lines] = useState(false),
    [level, enable] = useState(false),
    [angle, rotate] = useState(0);
  const [hidden, hide] = useState(false),
    [processing, process] = useState(false),
    [loading, busy] = useState(false),
    [timer, delay] = useState(0),
    [count, tick] = useState(0),
    [beeps, beep] = useState(false),
    [sound, click] = useState(false),
    [pending, queue] = useState(0),
    [failed, retain] = useState<Shot[]>([]);
  const {
    offlineReady: [offline],
    needRefresh: [update],
    updateServiceWorker,
  } = useRegisterSW();
  const active = page === "Camera",
    cam = useCamera(active, front, report),
    clock = useRef(gate()),
    audio = useRef<AudioContext | null>(null),
    writes = useRef(Promise.resolve()),
    last = useRef(0);
  const voice = useVoice(active && cam.ready, trigger, report);
  const [a, b] = ratio.split(":").map(Number),
    ratioN = a / b,
    flip =
      (cam.settings.facingMode ? cam.settings.facingMode === "user" : front) &&
      mirror,
    digital = cam.available("zoom") ? 1 : zoom;
  const points = useRef(new Map<number, Point>());
  const blocking = !!(
    pending ||
    unsaved ||
    failed.length ||
    count ||
    loading ||
    processing
  );
  useEffect(() => {
    void db.settings.get("ratio").then((x) => {
      if (x) aspect(x.value);
    });
    function errors(e: PromiseRejectionEvent) {
      report("Operation failed. Check free space. " + e.reason);
    }
    window.addEventListener("unhandledrejection", errors);
    return () => window.removeEventListener("unhandledrejection", errors);
  }, []);
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((s) => space(Math.round((s.usage ?? 0) / 1048576) + " MB used"));
  }, [refs.length, shots.length]);
  useEffect(() => {
    function reset() {
      hide(false);
      points.current.clear();
      cancel();
    }
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);
  useEffect(() => {
    if (!cam.ready) cancel();
  }, [cam.ready]);
  useEffect(() => {
    if (!level || !active) return;
    function read(e: DeviceOrientationEvent) {
      if (e.gamma != null && e.beta != null)
        rotate(
          tilt(
            e.gamma,
            e.beta,
            screen.orientation?.angle ?? window.orientation ?? 0,
          ),
        );
    }
    window.addEventListener("deviceorientation", read);
    return () => window.removeEventListener("deviceorientation", read);
  }, [level, active]);
  async function motion() {
    if (level) return enable(false);
    try {
      const D = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<string>;
      };
      if (D.requestPermission && (await D.requestPermission()) !== "granted")
        throw Error();
      enable(true);
    } catch {
      report("Motion permission unavailable.");
    }
  }
  function navigate(name: string) {
    expand(false);
    cancel();
    hide(false);
    points.current.clear();
    go(name);
    report("");
  }
  function choose(r?: Ref) {
    select(r);
    setPose(r?.pose ?? initial);
    navigate("Camera");
    if (r) void db.refs.update(r.id, { time: Date.now() });
  }
  function change(part: Partial<Pose>) {
    const pose = { ...p, ...part };
    setPose(pose);
    if (ref) void db.refs.update(ref.id, { pose });
  }
  async function mode(mode: Pose["mode"]) {
    if (!ref) return;
    if (mode === "Original" || ref[mode]) return change({ mode });
    process(true);
    try {
      const layers = await segment(ref.preview);
      await db.refs.update(ref.id, layers);
      select({ ...ref, ...layers });
      change({ mode });
      report("");
    } catch (e) {
      change({ mode: "Original" });
      report("Try again with a clearer portrait. " + (e as Error).message);
    } finally {
      process(false);
    }
  }
  function pointer(e: React.PointerEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function drag(e: React.PointerEvent) {
    const map = points.current;
    if (count || !map.has(e.pointerId) || p.locked || !ref || processing)
      return;
    const start = Array.from(map.values());
    map.set(e.pointerId, pointer(e));
    const rect = e.currentTarget.getBoundingClientRect();
    change(move(p, start, Array.from(map.values()), rect.width, rect.height));
  }
  function focus(e: React.PointerEvent) {
    if (count || !cam.available("pointsOfInterest") || !cam.video.current)
      return;
    const v = cam.video.current,
      { width, height } = e.currentTarget.getBoundingClientRect(),
      pt = pointer(e),
      scale = Math.max(width / v.videoWidth, height / v.videoHeight) * digital;
    void cam.apply("pointsOfInterest", [
      {
        x: 0.5 + ((flip ? -1 : 1) * (pt.x - width / 2)) / scale / v.videoWidth,
        y: 0.5 + (pt.y - height / 2) / scale / v.videoHeight,
      },
    ]);
  }
  function unlock() {
    if (window.AudioContext) {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    }
  }
  function tone(freq: number) {
    const ctx = audio.current;
    if (!ctx || voice.active) return;
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.frequency.value = freq;
    g.gain.value = 0.08;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.09);
  }
  function cancel() {
    clock.current.cancel();
    tick(0);
  }
  function persist(job: () => Promise<void>) {
    queue((x) => x + 1);
    writes.current = writes.current
      .then(job)
      .catch((e) => report("Save failed. Free space and retry. " + e.message))
      .finally(() => queue((x) => x - 1));
  }
  async function saveReference(r: Ref) {
    try {
      await db.refs.add(r);
      hold(undefined);
      choose(r);
      report("Reference saved");
    } catch (e) {
      hold(r);
      throw e;
    }
  }
  async function store(s: Shot) {
    try {
      if (!s.thumb.size) s.thumb = await encode(await resize(s.blob, 240));
      await saveShot(s);
      retain((list) => list.filter((x) => x.id !== s.id));
      report("Saved to gallery");
    } catch (e) {
      retain((list) => [...list.filter((x) => x.id !== s.id), s]);
      throw e;
    }
  }
  function trigger() {
    if (
      !cam.ready ||
      processing ||
      (!ref && (pending || unsaved)) ||
      document.hidden ||
      Date.now() - last.current < 300
    )
      return;
    clock.current.start(
      timer,
      (n) => {
        tick(n);
        if (n && beeps) tone(650);
      },
      () => {
        last.current = Date.now();
        const v = cam.video.current;
        if (!v || document.hidden) return;
        try {
          const image = frame(v, ratioN, digital, flip),
            time = Date.now();
          void image.catch(() => {});
          if (sound) tone(1100);
          persist(async () => {
            const blob = await image;
            if (ref)
              await store({
                blob,
                id: crypto.randomUUID(),
                ref: ref.id,
                pose: p,
                time,
                fav: false,
                thumb: new Blob(),
              });
            else {
              const r = await reference(
                blob,
                "Portrait " + new Date(time).toLocaleString(),
              );
              await saveReference(r);
            }
          });
        } catch (e) {
          report(String(e));
        }
      },
    );
  }
  useEffect(() => {
    if (!["Saved to gallery", "Reference saved"].includes(msg)) return;
    const t = setTimeout(() => report(""), 1800);
    return () => clearTimeout(t);
  }, [msg, pending]);
  const hardware = cam.available("zoom"),
    currentZoom = hardware ? cam.settings.zoom! : zoom,
    minZoom = hardware ? cam.caps.zoom!.min : 1,
    maxZoom = hardware ? cam.caps.zoom!.max : 4;
  const layer = ref && (p.mode === "Original" ? ref.preview : ref[p.mode]);
  return (
    <main className={active ? "shooting" : "photos"}>
      {!active && (
        <>
          <header>
            <strong>
              <Aperture /> Poser
            </strong>
            <small>
              v{version} ·{" "}
              {offline || navigator.serviceWorker?.controller
                ? "Offline ready"
                : "Local only"}
            </small>
          </header>
          <nav>
            {["References", "Camera", "Gallery"].map((name, i) => (
              <button
                key={name}
                disabled={processing || loading || (!!pending && !ref)}
                aria-pressed={name === page}
                onClick={() => navigate(name)}
              >
                {[<Images />, <Camera />, <Grid3X3 />][i]}
                {name}
              </button>
            ))}
          </nav>
        </>
      )}
      <div className="notices">
        {update && (
          <button disabled={blocking} onClick={() => updateServiceWorker(true)}>
            Apply update
          </button>
        )}
        {(msg || pending > 0) && (
          <button role="status" onClick={() => report("")}>
            {pending ? "Saving… " + pending : msg}
          </button>
        )}
        {unsaved && (
          <div>
            Unsaved reference{" "}
            <button
              disabled={!!pending}
              onClick={() => persist(() => saveReference(unsaved))}
            >
              Retry
            </button>
            <Export shots={[unsaved]} />
          </div>
        )}
        {failed.map((s) => (
          <div key={s.id}>
            Unsaved photo{" "}
            <button
              disabled={!!pending}
              onClick={() => persist(() => store(s))}
            >
              Retry
            </button>
            <Export shots={[s]} />
          </div>
        ))}
      </div>
      {page === "References" ? (
        <Library {...{ refs, choose, report, busy }} />
      ) : page === "Gallery" ? (
        <Gallery {...{ refs, shots }} />
      ) : (
        <div className="camera">
          <div className="rail">
            <button
              aria-label="References"
              disabled={processing || (!!pending && !ref)}
              onClick={() => navigate("References")}
            >
              {ref ? <Pic blob={ref.thumb} /> : <Images />}
            </button>
            {ref ? (
              <button
                disabled={processing || !!count}
                aria-label="Lock"
                aria-pressed={p.locked}
                onClick={() => change({ locked: !p.locked })}
              >
                {p.locked ? <Lock /> : <Unlock />}
              </button>
            ) : (
              <button
                aria-label="Grid"
                aria-pressed={grid}
                onClick={() => lines(!grid)}
              >
                <Grid3X3 />
              </button>
            )}
            <button
              className="more"
              aria-label="Camera controls"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              <ChevronUp />
            </button>
            {ref ? (
              <button
                aria-label="Hold to hide"
                className="peek"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  hide(true);
                }}
                onLostPointerCapture={() => hide(false)}
                onPointerCancel={() => hide(false)}
                onPointerUp={() => hide(false)}
                onBlur={() => hide(false)}
              >
                <EyeOff />
              </button>
            ) : (
              <button aria-label="Level" aria-pressed={level} onClick={motion}>
                <Minus />
              </button>
            )}
            <div className="timer" data-on={!!timer}>
              {timer ? <span>{timer}s</span> : <Timer />}
              <select
                disabled={!!count}
                aria-label="Timer"
                value={timer}
                onChange={(e) => delay(+e.target.value)}
              >
                {[0, 3, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n ? n + " s" : "Timer"}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div
            className="stage"
            style={{ "--ratio": ratioN } as React.CSSProperties}
          >
            <div
              className="frame"
              style={
                {
                  aspectRatio: String(ratioN),
                } as React.CSSProperties
              }
              onPointerDown={(e) => {
                if (
                  e.target === e.currentTarget &&
                  !count &&
                  points.current.size < 2
                ) {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  points.current.set(e.pointerId, pointer(e));
                }
              }}
              onPointerMove={drag}
              onLostPointerCapture={(e) => points.current.delete(e.pointerId)}
              onPointerUp={(e) => {
                const a = points.current.get(e.pointerId),
                  b = pointer(e);
                if (
                  a &&
                  points.current.size === 1 &&
                  Math.hypot(a.x - b.x, a.y - b.y) < 4 &&
                  (p.locked || !ref)
                )
                  focus(e);
                points.current.delete(e.pointerId);
              }}
            >
              <video
                ref={cam.video}
                playsInline
                muted
                style={{
                  transform:
                    "scale(" +
                    (flip ? -digital : digital) +
                    "," +
                    digital +
                    ")",
                }}
              />
              {layer && (
                <Pic
                  blob={layer}
                  className="overlay"
                  style={{
                    opacity: hidden ? 0 : p.opacity / 100,
                    transform: transform(p),
                  }}
                />
              )}
              {grid && <div className="grid" />}
              {level && (
                <div
                  className="level"
                  style={{ transform: "rotate(" + angle + "rad)" }}
                />
              )}
              {!!count && <b>{count}</b>}
              {!cam.ready && (
                <button
                  onClick={() => {
                    report("");
                    cam.reconnect();
                  }}
                >
                  Reconnect camera
                </button>
              )}
            </div>

            {processing && <div className="finding">Finding person…</div>}
            {!expanded && cam.ready && (
              <div className="lenses" aria-label="Zoom">
                {[0.5, 1, 2, 4]
                  .filter((z) => z >= minZoom && z <= maxZoom)
                  .map((z) => (
                    <button
                      key={z}
                      aria-label={
                        z + "× " + (hardware ? "camera zoom" : "digital zoom")
                      }
                      disabled={!!count}
                      aria-pressed={currentZoom === z}
                      onClick={() =>
                        hardware ? cam.apply("zoom", z) : magnify(z)
                      }
                    >
                      {z === 0.5 ? ".5" : z}
                      {currentZoom === z ? "×" : ""}
                    </button>
                  ))}
                {![0.5, 1, 2, 4].includes(currentZoom) && (
                  <button
                    disabled={!!count}
                    aria-pressed="true"
                    onClick={() => expand(true)}
                  >
                    {+currentZoom.toFixed(1)}×
                  </button>
                )}
              </div>
            )}
          </div>
          {expanded && (
            <div className="drawer">
              <div className="drawerTitle">
                Camera controls
                <button
                  aria-label="Close controls"
                  onClick={() => expand(false)}
                >
                  <X />
                </button>
              </div>
              {ref && (
                <fieldset className="row" disabled={processing || !!count}>
                  <button
                    disabled={p.locked}
                    aria-label="Flip reference"
                    aria-pressed={p.flip}
                    onClick={() => change({ flip: !p.flip })}
                  >
                    <FlipHorizontal /> Flip
                  </button>
                  <button
                    disabled={p.locked}
                    aria-label="Rotate"
                    onClick={() => change({ angle: p.angle + Math.PI / 2 })}
                  >
                    <RotateCw /> Rotate
                  </button>
                </fieldset>
              )}
              <fieldset disabled={!!count}>
                <div className="row">
                  <select
                    aria-label="Aspect ratio"
                    value={ratio}
                    onChange={(e) => {
                      aspect(e.target.value);
                      void db.settings.put({
                        key: "ratio",
                        value: e.target.value,
                      });
                    }}
                  >
                    {["1:1", "3:4", "9:16", "4:3", "16:9"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <button aria-pressed={grid} onClick={() => lines(!grid)}>
                    Grid
                  </button>
                  <button aria-pressed={level} onClick={motion}>
                    Level
                  </button>
                  {(cam.settings.facingMode
                    ? cam.settings.facingMode === "user"
                    : front) && (
                    <button
                      aria-pressed={mirror}
                      onClick={() => reflect(!mirror)}
                    >
                      Mirror
                    </button>
                  )}
                </div>
                {(["zoom", "exposureCompensation"] as const).map((k) =>
                  cam.available(k) ? (
                    <label key={k}>
                      {k === "zoom" ? "Lens zoom" : "Exposure"}
                      <input
                        type="range"
                        min={cam.caps[k]?.min}
                        max={cam.caps[k]?.max}
                        step={cam.caps[k]?.step || 0.1}
                        value={cam.settings[k]}
                        onChange={(e) => cam.apply(k, +e.target.value)}
                      />
                      {cam.settings[k]}
                    </label>
                  ) : k === "zoom" ? (
                    <label key={k}>
                      Digital zoom
                      <input
                        type="range"
                        min="1"
                        max="4"
                        step=".1"
                        value={zoom}
                        onChange={(e) => magnify(+e.target.value)}
                      />
                      {zoom}×
                    </label>
                  ) : null,
                )}
                {cam.available("torch") && (
                  <button
                    aria-pressed={cam.settings.torch}
                    onClick={() => cam.apply("torch", !cam.settings.torch)}
                  >
                    Torch
                  </button>
                )}
                <div className="row">
                  <button
                    disabled={voice.active}
                    aria-pressed={beeps}
                    onClick={() => {
                      unlock();
                      beep(!beeps);
                    }}
                  >
                    Beeps
                  </button>
                  <button
                    disabled={voice.active}
                    aria-pressed={sound}
                    onClick={() => {
                      unlock();
                      click(!sound);
                    }}
                  >
                    Shutter FX
                  </button>
                  <button
                    disabled={!cam.ready}
                    aria-pressed={voice.active}
                    onClick={voice.toggle}
                  >
                    {voice.active ? "Say “capture”" : "Voice"}
                  </button>
                </div>
              </fieldset>
              {cam.available("pointsOfInterest") && (
                <small>Tap to focus {ref ? "with alignment locked" : ""}</small>
              )}
            </div>
          )}
          <div className="panel">
            {ref ? (
              <fieldset disabled={processing || !!count}>
                <label className="opacity">
                  <Blend />
                  <input
                    aria-label="Opacity"
                    type="range"
                    value={p.opacity}
                    onChange={(e) => change({ opacity: +e.target.value })}
                  />
                  <span>{p.opacity}%</span>
                </label>
                <div className="modes">
                  {(["Original", "Cutout", "Outline"] as const).map((m) => (
                    <button
                      key={m}
                      aria-pressed={p.mode === m}
                      onClick={() => mode(m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : (
              <div className="referenceMode">
                <button
                  onClick={() => navigate("References")}
                  disabled={!!pending}
                >
                  <Images />
                  Choose reference
                </button>
                <span>Take reference</span>
              </div>
            )}
            <div className="shutter">
              <button
                className="recent"
                aria-label="Gallery"
                disabled={processing || (!!pending && !ref)}
                onClick={() => navigate("Gallery")}
              >
                {shots.length ? <Pic blob={shots[0].thumb} /> : <ImageIcon />}
              </button>
              <button
                className="snap"
                aria-label={
                  count
                    ? "Cancel countdown"
                    : ref
                      ? "Capture"
                      : "Save reference"
                }
                disabled={
                  !cam.ready || processing || (!ref && !!(pending || unsaved))
                }
                onClick={() => {
                  unlock();
                  if (count) cancel();
                  else {
                    expand(false);
                    trigger();
                  }
                }}
              >
                {count ? "Stop" : ""}
              </button>

              <button
                aria-label="Switch camera"
                disabled={!!count}
                onClick={() => {
                  switchSide(!front);
                  magnify(1);
                }}
              >
                <RefreshCw />
              </button>
            </div>
          </div>
        </div>
      )}
      {!active && (
        <footer>
          {usage} · Photos stay on this device. Clearing site data can erase
          them. Export favourites regularly.
        </footer>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
