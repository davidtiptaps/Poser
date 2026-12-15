import { build } from "vite";
import { renameSync, existsSync, rmSync } from "node:fs";
await build({ build: { outDir: ".stage" } });
if (!existsSync(".stage/sw.js")) throw Error("Missing offline shell");
rmSync(".previous", { recursive: true, force: true });
if (existsSync("dist")) renameSync("dist", ".previous");
try {
  renameSync(".stage", "dist");
} catch (e) {
  if (existsSync(".previous")) renameSync(".previous", "dist");
  throw e;
}
