import { PNG } from "pngjs";
import { writeFileSync } from "node:fs";
for (const n of [180, 192, 512]) {
  const png = new PNG({ width: n, height: n });
  for (let i = 0; i < n * n; i++) {
    let x = Math.abs((i % n) / n - 0.5),
      y = Math.abs(Math.floor(i / n) / n - 0.5),
      r = Math.hypot(x, y);
    png.data.set(
      (Math.max(x, y) < 0.275 &&
        Math.max(x, y) > 0.236 &&
        Math.min(x, y) > 0.13) ||
        (r < 0.156 && r > 0.108)
        ? [215, 255, 124, 255]
        : [19, 21, 22, 255],
      i * 4,
    );
  }
  writeFileSync("public/" + n + ".png", PNG.sync.write(png));
}
