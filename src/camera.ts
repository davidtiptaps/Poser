import { useEffect, useRef, useState } from "react";
export function gate() {
  let busy = false,
    handle: number | undefined;
  function cancel() {
    clearTimeout(handle);
    busy = false;
  }
  return {
    cancel,
    start(seconds: number, tick: (n: number) => void, fire: () => void) {
      if (busy) return false;
      busy = true;
      function step() {
        tick(seconds);
        if (seconds-- > 0) handle = window.setTimeout(step, 1000);
        else {
          busy = false;
          fire();
        }
      }
      step();
      return true;
    },
  };
}
type Range = { min: number; max: number; step: number };
type Props = {
  facingMode: string;
  zoom: number;
  exposureCompensation: number;
  torch: boolean;
  pointsOfInterest: { x: number; y: number }[];
};
export function useCamera(
  enabled: boolean,
  front: boolean,
  report: (s: string) => void,
) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false),
    [run, retry] = useState(0),
    [track, setTrack] = useState<MediaStreamTrack>(),
    [settings, set] = useState<Partial<Props>>({}),
    [failed, fail] = useState<string[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const v = video.current!;
    const reduced = run > 0;
    let stream: MediaStream | undefined,
      epoch = 0;
    function stop() {
      epoch++;
      stream?.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
      setReady(false);
      setTrack(undefined);
      set({});
      fail([]);
    }
    async function start() {
      stop();
      if (document.hidden) return;
      const id = epoch;
      try {
        if (!isSecureContext || !navigator.mediaDevices)
          throw Error("Use HTTPS or localhost for camera access.");
        const next = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: front ? "user" : "environment" },
            width: { ideal: reduced ? 1920 : 4096 },
            height: { ideal: reduced ? 1080 : 3072 },
          },
          audio: false,
        });
        if (epoch !== id) {
          next.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = next;
        const t = next.getVideoTracks()[0];
        t.onended = () => {
          if (id === epoch) {
            stop();
            report("Camera interrupted. Reconnect to continue.");
          }
        };
        t.onmute = () => {
          if (id === epoch) setReady(false);
        };
        t.onunmute = () => {
          if (id === epoch)
            void v
              .play()
              .then(check)
              .catch(() => setReady(false));
        };
        v.srcObject = next;
        await v.play();
        if (epoch !== id) return;
        setTrack(t);
        set(t.getSettings() as Partial<Props>);
        check();
      } catch (e) {
        if (epoch !== id) return;
        stop();
        report(
          (
            {
              NotAllowedError:
                "Camera denied. Allow camera access in Safari settings.",
              NotReadableError: "Camera busy. Close other camera apps.",
              NotFoundError: "No camera found.",
            } as Record<string, string>
          )[(e as Error).name] || (e as Error).message,
        );
      }
    }
    function check() {
      setReady(
        Boolean(
          stream &&
          v.srcObject === stream &&
          !v.paused &&
          v.readyState >= 2 &&
          v.videoWidth &&
          v.videoHeight &&
          !stream.getVideoTracks()[0].muted,
        ),
      );
    }
    v.onplaying = v.onresize = v.onpause = v.onloadeddata = check;
    document.addEventListener("visibilitychange", start);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", start);
    void start();
    return () => {
      document.removeEventListener("visibilitychange", start);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", start);
      v.onplaying = v.onresize = v.onpause = v.onloadeddata = null;
      stop();
    };
  }, [enabled, front, run]);
  const caps = (track?.getCapabilities?.() ?? {}) as {
    zoom?: Range;
    exposureCompensation?: Range;
    torch?: boolean;
    pointsOfInterest?: unknown;
  };
  async function apply<K extends keyof Props>(key: K, value: Props[K]) {
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ [key]: value }] });
      if (track.readyState !== "live") return;
      const s = track.getSettings() as Partial<Props>;
      if (JSON.stringify(s[key]) !== JSON.stringify(value)) throw Error();
      set(s);
    } catch {
      fail((old) => [...old, key]);
      report("Camera could not confirm " + key);
    }
  }
  function available(k: Exclude<keyof Props, "facingMode">) {
    if (
      (k === "zoom" || k === "exposureCompensation") &&
      caps[k]?.max === caps[k]?.min
    )
      return false;
    return !!caps[k] && settings[k] !== undefined && !failed.includes(k);
  }
  return {
    video,
    ready,
    reconnect: () => retry((x) => x + 1),
    caps,
    settings,
    apply,
    available,
  };
}
export function tilt(gamma: number, beta: number, rotation: number) {
  const r = (rotation * Math.PI) / 180;
  const a =
    Math.atan2(
      Math.sin((gamma * Math.PI) / 180) * Math.cos((beta * Math.PI) / 180),
      Math.sin((beta * Math.PI) / 180),
    ) - r;
  return Math.atan(Math.tan(a));
}
