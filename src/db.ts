import Dexie, { type Table } from "dexie";
export const initial = {
  x: 0,
  y: 0,
  scale: 1,
  angle: 0,
  flip: false,
  locked: false,
  opacity: 50,
  mode: "Original" as "Original" | "Cutout" | "Outline",
};
export type Pose = typeof initial;
type Photo = {
  id: string;
  blob: Blob;
  thumb: Blob;
  fav: boolean;
  time: number;
};
export type Ref = Photo & {
  name: string;
  tags: string[];
  folder: string;
  pose: Pose;
  preview: Blob;
  Cutout?: Blob;
  Outline?: Blob;
};
export type Shot = Photo & { ref: string; pose: Pose };
export function database(name: string) {
  const d = new Dexie(name) as Dexie & {
    refs: Table<Ref, string>;
    shots: Table<Shot, string>;
    settings: Table<{ key: string; value: string }, string>;
  };
  d.version(1).stores({ refs: "id,time", shots: "id,ref,time" });
  d.version(2)
    .stores({ settings: "key" })
    .upgrade((tx) =>
      tx
        .table("refs")
        .toCollection()
        .modify((r) => {
          r.tags ??= [];
          r.pose = { ...initial, ...r.pose };
          r.preview ??= r.blob;
        }),
    );
  return d;
}
export const db = database("poser");
export function removeRef(id: string) {
  return db.transaction("rw", db.refs, db.shots, async () => {
    if (await db.shots.where({ ref: id }).count())
      throw Error(
        "Keep this reference until its photos have been exported and deleted.",
      );
    await db.refs.delete(id);
  });
}
export function saveShot(s: Shot) {
  return db.transaction("rw", db.refs, db.shots, async () => {
    if (!(await db.refs.get(s.ref))) throw Error("Missing reference");
    await db.shots.put(s);
  });
}
