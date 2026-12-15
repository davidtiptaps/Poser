import { initial, type Ref, type Pose } from "./db";
export function crop(w: number, h: number, ratio: number, zoom: number) {
  const width = Math.min(w, h * ratio) / zoom,
    height = width / ratio;
  return [(w - width) / 2, (h - height) / 2, width, height] as const;
}
export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c.getContext("2d")!;
}
export function encode(ctx: CanvasRenderingContext2D, type = "image/jpeg") {
  return new Promise<Blob>((resolve, reject) =>
    ctx.canvas.toBlob(
      (b) => {
        ctx.canvas.width = 0;
        b ? resolve(b) : reject(Error("Encoding failed"));
      },
      type,
      0.96,
    ),
  );
}
export function frame(
  v: HTMLVideoElement,
  ratio: number,
  zoom: number,
  mirror: boolean,
) {
  if (v.readyState < 2 || !v.videoWidth) throw Error("Waiting for camera");
  const box = crop(v.videoWidth, v.videoHeight, ratio, zoom),
    ctx = canvas(box[2], box[3]),
    { width, height } = ctx.canvas;
  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(v, ...box, 0, 0, width, height);
  return encode(ctx);
}
export async function resize(blob: Blob, max: number) {
  const img = new Image(),
    url = URL.createObjectURL(blob);
  try {
    img.src = url;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)),
      ctx = canvas(
        Math.max(1, img.naturalWidth * k),
        Math.max(1, img.naturalHeight * k),
      );
    ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return ctx;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function reference(blob: Blob, name: string): Promise<Ref> {
  const preview = await encode(await resize(blob, 1600));
  return {
    id: crypto.randomUUID(),
    blob,
    preview,
    thumb: await encode(await resize(preview, 240)),
    name,
    time: Date.now(),
    pose: initial,
    tags: [],
    folder: "",
    fav: false,
  };
}
export function edges(a: Float32Array, w: number, h: number, i: number) {
  return (
    a[i] >= 0.5 &&
    (i % w === 0 ||
      i % w === w - 1 ||
      i < w ||
      i >= w * (h - 1) ||
      [1, -1, w, -w].some((d) => a[i + d] < 0.5))
  );
}
export async function segment(blob: Blob) {
  const { ImageSegmenter, FilesetResolver } =
    await import("@mediapipe/tasks-vision");
  const ctx = await resize(blob, 768),
    { width: w, height: h } = ctx.canvas;
  const model = await ImageSegmenter.createFromOptions(
    await FilesetResolver.forVisionTasks("/wasm"),
    {
      baseOptions: { modelAssetPath: "/person.tflite" },
      outputConfidenceMasks: true,
    },
  );
  try {
    const result = model.segment(ctx.canvas);
    try {
      const mask = result.confidenceMasks![0],
        a = mask.getAsFloat32Array();
      if (a.length !== w * h || !a.some((x) => x >= 0.5))
        throw Error("No person detected");
      const pixels = ctx.getImageData(0, 0, w, h),
        line = canvas(w, h);
      line.fillStyle = "white";
      for (let i = 0; i < a.length; i++) {
        pixels.data[4 * i + 3] =
          255 * Math.max(0, Math.min(1, (a[i] - 0.3) * 2.5));
        if (edges(a, w, h, i))
          line.fillRect((i % w) - 1, Math.floor(i / w) - 1, 3, 3);
      }
      ctx.putImageData(pixels, 0, 0);
      return {
        Cutout: await encode(ctx, "image/png"),
        Outline: await encode(line, "image/png"),
      };
    } finally {
      result.close();
    }
  } finally {
    model.close();
  }
}
export type Point = { x: number; y: number };
export function move(
  p: Pose,
  start: Point[],
  end: Point[],
  w: number,
  h: number,
) {
  if (p.locked) return p;
  function pair([a, b = a]: Point[]) {
    return {
      x: (a.x + b.x) / 2 - w / 2,
      y: (a.y + b.y) / 2 - h / 2,
      d: Math.hypot(b.x - a.x, b.y - a.y),
      r: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }
  const a = pair(start),
    b = pair(end),
    r = b.r - a.r,
    scale = Math.max(0.1, Math.min(10, p.scale * (a.d ? b.d / a.d : 1))),
    k = scale / p.scale,
    x = p.x * w - a.x,
    y = p.y * h - a.y;
  return {
    ...p,
    scale,
    angle: p.angle + r,
    x: (b.x + k * (x * Math.cos(r) - y * Math.sin(r))) / w,
    y: (b.y + k * (x * Math.sin(r) + y * Math.cos(r))) / h,
  };
}
export function transform(p: Pose) {
  return (
    "translate(" +
    p.x * 100 +
    "%," +
    p.y * 100 +
    "%) rotate(" +
    p.angle +
    "rad) scale(" +
    p.scale * (p.flip ? -1 : 1) +
    "," +
    p.scale +
    ")"
  );
}
