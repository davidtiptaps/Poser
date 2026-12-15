import { useRef, useEffect, useState } from "react";
interface Recognition {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  start(): void;
  abort(): void;
  onresult: (e: {
    results: ArrayLike<[{ transcript: string }]>;
    resultIndex: number;
  }) => void;
  onend: () => void;
  onerror: () => void;
}
type Constructor = {
  new (): Recognition;
  available?: (o: { langs: string[]; processLocally: true }) => Promise<string>;
};
export function useVoice(
  enabled: boolean,
  trigger: () => void,
  report: (s: string) => void,
) {
  const current = useRef<Recognition | null>(null),
    action = useRef(trigger),
    epoch = useRef(0);
  action.current = trigger;
  const [active, set] = useState(false);
  function stop() {
    epoch.current++;
    const r = current.current;
    current.current = null;
    r?.abort();
    set(false);
  }
  useEffect(() => {
    if (!enabled) stop();
    document.addEventListener("visibilitychange", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", stop);
    };
  }, [enabled]);
  async function toggle() {
    if (active) return stop();
    const id = ++epoch.current;
    try {
      const C = (window as unknown as { SpeechRecognition?: Constructor })
        .SpeechRecognition;
      if (
        !C?.available ||
        (await C.available({ langs: ["en-US"], processLocally: true })) !==
          "available"
      )
        throw Error();
      const r = new C();
      if (!("processLocally" in r)) throw Error();
      r.processLocally = true;
      if (!r.processLocally || id !== epoch.current) return;
      r.lang = "en-US";
      r.continuous = true;
      let last = 0;
      r.onresult = (e) => {
        if (
          current.current === r &&
          Date.now() - last > 2200 &&
          /\bcapture\b/i.test(e.results[e.resultIndex][0].transcript)
        ) {
          last = Date.now();
          action.current();
        }
      };
      r.onend = () => {
        if (current.current === r) {
          current.current = null;
          set(false);
        }
      };
      r.onerror = () => {
        if (current.current === r) {
          stop();
          report("Voice stopped. Check microphone permissions.");
        }
      };
      current.current = r;
      r.start();
      set(true);
    } catch {
      if (id === epoch.current) {
        stop();
        report("Offline English recognition unavailable. Use touch or timer.");
      }
    }
  }
  return { active, toggle, stop };
}
