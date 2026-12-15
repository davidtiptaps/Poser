import { useEffect, useState } from "react";
import { Star, Trash2, ArrowLeft } from "lucide-react";
import { db, type Shot, type Ref } from "./db";
import { transform } from "./images";
export function Pic({
  blob,
  ...props
}: { blob: Blob } & React.ImgHTMLAttributes<HTMLImageElement>) {
  const [src, set] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img alt="" draggable={false} src={src} {...props} />;
}
export function Export({ shots }: { shots: Pick<Shot, "id" | "blob">[] }) {
  const [fallback, set] = useState(false);
  const files = shots.map(
    (s) => new File([s.blob], "poser-" + s.id + ".jpg", { type: "image/jpeg" }),
  );
  async function share() {
    try {
      if (!navigator.canShare?.({ files })) throw Error();
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== "AbortError") set(true);
    }
  }
  return (
    <>
      <button className="accent" onClick={share}>
        Share / save ({shots.length})
      </button>
      <details open={fallback || undefined}>
        <summary>Download individually</summary>
        {fallback && (
          <p>Sharing unavailable. Try fewer files or download below.</p>
        )}
        {files.map((f) => (
          <button
            key={f.name}
            onClick={() => {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(f);
              a.download = f.name;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 30000);
            }}
          >
            Download {f.name.slice(6, 14)}
          </button>
        ))}
      </details>
    </>
  );
}
export function Gallery({ refs, shots }: { refs: Ref[]; shots: Shot[] }) {
  const [ids, select] = useState<string[]>([]),
    [compare, open] = useState(""),
    [split, set] = useState(false),
    [position, slide] = useState(50);
  const selected = shots.filter((s) => ids.includes(s.id)),
    s = shots.find((x) => x.id === compare),
    r = refs.find((x) => x.id === s?.ref);
  if (s && r)
    return (
      <section>
        <div className="row">
          <button onClick={() => open("")}>
            <ArrowLeft /> Gallery
          </button>
          <button onClick={() => set(!split)}>
            {split ? "Side by side" : "Reveal"}
          </button>
        </div>
        <p>Reference · Photo</p>
        <div className={"compare " + (split ? "split" : "")}>
          <div>
            <Pic blob={s.blob} style={{ visibility: "hidden" }} />
            <Pic
              className="overlay"
              blob={r.preview}
              style={{ transform: transform(s.pose) }}
            />
          </div>
          <div
            style={{
              clipPath: split ? "inset(0 0 0 " + position + "%)" : undefined,
            }}
          >
            <Pic blob={s.blob} />
          </div>
          {split && <i style={{ left: position + "%" }} />}
        </div>
        {split && (
          <input
            aria-label="Reveal position"
            type="range"
            value={position}
            onChange={(e) => slide(+e.target.value)}
          />
        )}
        <Export shots={[s]} />
      </section>
    );
  return (
    <section>
      <h2>Gallery</h2>
      {!shots.length && <p>Photos will appear here grouped by reference.</p>}
      {!!selected.length && (
        <div className="tools">
          <Export shots={selected} />
          <button onClick={() => select([])}>Clear</button>
          <button
            onClick={async () => {
              if (confirm("Permanently delete selected photos?")) {
                await db.shots.bulkDelete(ids);
                select([]);
              }
            }}
          >
            <Trash2 /> Delete
          </button>
        </div>
      )}
      {refs.map((r) => {
        const group = shots.filter((s) => s.ref === r.id);
        return (
          !!group.length && (
            <article key={r.id}>
              <h3>
                {r.name} · {group.length}
              </h3>
              <div className="tiles">
                {group.map((s) => (
                  <div key={s.id}>
                    <button
                      className="tile"
                      onClick={() => open(s.id)}
                      aria-label="Compare"
                    >
                      <Pic blob={s.thumb} />
                    </button>
                    <div className="row">
                      <button
                        aria-label="Select photo"
                        aria-pressed={ids.includes(s.id)}
                        onClick={() =>
                          select(
                            ids.includes(s.id)
                              ? ids.filter((i) => i !== s.id)
                              : [...ids, s.id],
                          )
                        }
                      >
                        {ids.includes(s.id) ? "✓" : "○"}
                      </button>
                      <button
                        aria-label="Favourite photo"
                        aria-pressed={s.fav}
                        onClick={() => db.shots.update(s.id, { fav: !s.fav })}
                      >
                        <Star />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          )
        );
      })}
    </section>
  );
}
