import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".wasm": "application/wasm",
  ".txt": "text/plain",
};
export function server(identity, revision = () => "") {
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'",
    );
    if (!["GET", "HEAD"].includes(req.method)) {
      res.writeHead(405).end();
      return;
    }
    let path = req.url.split("?")[0];
    if (path === "/health") return res.end(identity);
    if (path === "/") path = "/index.html";
    if (!/^\/[\w./-]+$/.test(path) || path.includes(".."))
      return res.writeHead(404).end();
    try {
      const file = await readFile("dist" + path);
      res.setHeader(
        "Content-Type",
        mime[extname(path)] || "application/octet-stream",
      );
      res.end(path === "/sw.js" ? file.toString() + revision() : file);
    } catch {
      res.writeHead(404).end();
    }
  });
}
export function listen(s, port) {
  return new Promise((ok, no) => {
    s.once("error", no);
    s.listen({ host: "127.0.0.1", port, exclusive: true }, () => {
      s.off("error", no);
      ok(s.address().port);
    });
  });
}
