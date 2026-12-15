import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { server, listen } from "./static.mjs";
import { ports, config, choose, verify, target } from "./ports.mjs";
import { createServer } from "node:net";
function run(cmd, ...args) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    timeout: 20000,
    maxBuffer: 8000000,
  });
}
const exe = join(process.env.ProgramFiles, "Tailscale", "tailscale.exe");
function ts(...args) {
  return run(existsSync(exe) ? exe : "tailscale", ...args);
}
function status() {
  try {
    return config(ts("serve", "status", "--json"));
  } catch (e) {
    throw Error(
      "Check Tailscale login and run tailscale serve status --json before retrying. " +
        e.message,
    );
  }
}
function host() {
  const s = JSON.parse(ts("status", "--json")),
    h = s.Self?.DNSName?.replace(/\.$/, "");
  if (s.BackendState !== "Running" || !h || !/^[-a-z0-9.]+\.ts\.net$/i.test(h))
    throw Error("Connect Tailscale and enable MagicDNS.");
  return h;
}
function siblingPorts() {
  let text = "";
  function scan(dir, depth) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, item.name);
      if (
        item.isDirectory() &&
        depth &&
        ![
          "node_modules",
          "dist",
          "build",
          ".git",
          ".next",
          "target",
          "vendor",
        ].includes(item.name)
      )
        scan(path, depth - 1);
      if (
        item.isFile() &&
        (/\.(bat|cmd|ps1)$/i.test(item.name) ||
          /^(start|server|launcher|ports|origin|vite.config|package).*\.(m?js|ts|json)$/i.test(
            item.name,
          ))
      )
        text += "\n" + readFileSync(path, "utf8");
    }
  }
  for (const d of readdirSync("..", { withFileTypes: true }))
    if (d.isDirectory() && join(process.cwd(), "..", d.name) !== process.cwd())
      scan(join("..", d.name), 2);
  return ports(text);
}
function occupied() {
  const tcp = run("netstat.exe", "-an", "-p", "tcp")
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*TCP\s+\S+:(\d+)\s/i)?.[1])
    .filter(Boolean);
  if (!tcp.length) throw Error("Cannot read local TCP listeners.");
  return new Set([
    ...tcp.map(Number),
    ...siblingPorts(),
    ...ports(JSON.stringify(status())),
  ]);
}
async function probe(port) {
  const s = createServer();
  await listen(s, port);
  await new Promise((ok) => s.close(ok));
}
async function main() {
  const saved = existsSync("origin.json");
  const c = saved
    ? JSON.parse(readFileSync("origin.json", "utf8"))
    : { app: "poser", host: host(), id: crypto.randomUUID() };
  const identity = "poser/" + c.id;
  const app = server(identity);
  if (saved) {
    verify(c, status(), host());
    await listen(app, c.local);
  } else {
    const used = occupied();
    c.https = await choose(7443, used, probe);
    used.add(c.https);
    c.local = await choose(7790, used, (p) => listen(app, p));
    if (
      host() !== c.host ||
      occupied().has(c.https) ||
      ports(JSON.stringify(status())).has(c.local)
    )
      throw Error(
        "Configuration changed. Check listeners and Serve status before retrying.",
      );
    await probe(c.https);
    writeFileSync("origin.json", JSON.stringify(c, null, 2), { flag: "wx" });
    ts("serve", "--bg", "--https=" + c.https, target(c));
    verify(c, status(), host());
  }
  const url = "https://" + c.host + ":" + c.https;
  for (const base of [target(c), url]) {
    let ok = false;
    for (let n = 0; n < 6 && !ok; n++) {
      try {
        const response = await fetch(base + "/health", {
          redirect: "error",
          signal: AbortSignal.timeout(4000),
        });
        ok = response.ok && (await response.text()) === identity;
      } catch {}
      if (!ok) await new Promise((done) => setTimeout(done, 1500));
    }
    if (!ok)
      throw Error(
        "Health check failed at " +
          base +
          ". Check HTTPS certificates and origin.json. Keep the saved address.",
      );
  }
  console.log(
    "Open on both phones: " +
      url +
      "   Keep this window open for installation and updates.",
  );
}
main().catch((e) => {
  console.error(e.message, "\nSee README.md for recovery. Never reset Serve.");
  process.exit(1);
});
