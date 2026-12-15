import { useState, useRef } from "react";
import { Star, Camera, Plus, SlidersHorizontal, Scan } from "lucide-react";
import { db, removeRef, type Ref } from "./db";
import { reference } from "./images";
import { Pic } from "./gallery";
export function Library({
  refs,
  choose,
  report,
  busy,
}: {
  refs: Ref[];
  choose: (r?: Ref) => void;
  report: (s: string) => void;
  busy: (b: boolean) => void;
}) {
  const [query, q] = useState(""),
    [fav, f] = useState(false),
    [folder, d] = useState(""),
    [tag, t] = useState(""),
    [editing, edit] = useState(""),
    [loading, set] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function load(files: File[]) {
    set(true);
    busy(true);
    const bad = [];
    for (const file of files)
      try {
        await db.refs.add(await reference(file, file.name));
      } catch (e) {
        bad.push(file.name + " (" + (e as Error).name + ")");
      }
    report(
      bad.length
        ? "Could not import " + bad.join(", ")
        : files.length + " imported",
    );
    busy(false);
    set(false);
  }
  const filtered = refs.filter(
    (r) =>
      (!folder || folder === r.folder) &&
      (!tag || r.tags.includes(tag)) &&
      (!fav || r.fav) &&
      [r.name, ...r.tags].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section>
      <h2>References</h2>
      <div className="row">
        <input
          hidden
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          ref={input}
          onChange={(e) => {
            void load(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <button
          className="accent"
          disabled={loading}
          onClick={() => input.current?.click()}
        >
          <Plus />
          {loading ? "Importing…" : "Import photos"}
        </button>
        <button onClick={() => choose()}>
          <Camera /> Take reference
        </button>
      </div>
      {!refs.length ? (
        <div className="empty">
          <Scan size={58} />
          <h3>Recreate a portrait</h3>
          <p>
            Choose a photo to layer over your camera.
            <br />
            Line up your pose and capture a clean shot.
          </p>
        </div>
      ) : (
        <>
          <input
            type="search"
            placeholder="Search filenames or tags"
            value={query}
            onChange={(e) => q(e.target.value)}
          />
          <div className="row">
            <select
              aria-label="Folder"
              value={folder}
              onChange={(e) => d(e.target.value)}
            >
              <option value="">All folders</option>
              {[...new Set(refs.map((r) => r.folder).filter(Boolean))].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
            <select
              aria-label="Tag"
              value={tag}
              onChange={(e) => t(e.target.value)}
            >
              <option value="">All tags</option>
              {[...new Set(refs.flatMap((r) => r.tags))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button
              aria-label="Favourites"
              aria-pressed={fav}
              onClick={() => f(!fav)}
            >
              <Star />
            </button>
          </div>
          <h3>Recent · {filtered.length}</h3>
          <div className="tiles">
            {filtered.map((r) => (
              <div key={r.id}>
                <button className="tile" onClick={() => choose(r)}>
                  <Pic blob={r.thumb} />
                  <span>{r.name}</span>
                </button>
                <div className="row">
                  <button
                    aria-label="Favourite reference"
                    aria-pressed={r.fav}
                    onClick={() => db.refs.update(r.id, { fav: !r.fav })}
                  >
                    <Star />
                  </button>
                  <button
                    aria-label="Organize"
                    onClick={() => edit(editing === r.id ? "" : r.id)}
                  >
                    <SlidersHorizontal />
                  </button>
                </div>
                {editing === r.id && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      await db.refs.update(r.id, {
                        folder: String(data.get("folder")).trim(),
                        tags: [
                          ...new Set(
                            String(data.get("tags"))
                              .split(",")
                              .map((x) => x.trim())
                              .filter(Boolean),
                          ),
                        ],
                      });
                      edit("");
                    }}
                  >
                    <label>
                      Folder
                      <input name="folder" defaultValue={r.folder} />
                    </label>
                    <label>
                      Tags, comma separated
                      <input name="tags" defaultValue={r.tags.join(", ")} />
                    </label>
                    <button>Save</button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm("Delete this reference?"))
                          removeRef(r.id).catch((e) => report(e.message));
                      }}
                    >
                      Delete
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
