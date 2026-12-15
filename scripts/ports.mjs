export function ports(text) {
  return new Set(Array.from(text.matchAll(/\b7\d{3}\b/g), (m) => Number(m[0])));
}
export function config(raw) {
  const x = JSON.parse(raw);
  if (
    !x ||
    typeof x !== "object" ||
    Array.isArray(x) ||
    Object.keys(x).some(
      (k) =>
        ![
          "TCP",
          "Web",
          "AllowFunnel",
          "Services",
          "Foreground",
          "ETag",
          "Tun",
          "Version",
        ].includes(k),
    )
  )
    throw Error(
      "Unknown Serve configuration. Inspect tailscale serve status --json.",
    );
  for (const k of ["TCP", "Web", "AllowFunnel", "Services", "Foreground"]) {
    if (x[k] != null && (typeof x[k] !== "object" || Array.isArray(x[k])))
      throw Error("Unreadable Serve configuration");
  }
  return x;
}
export async function choose(start, taken, bind) {
  for (let i = start; i <= 7999; i++) {
    if (taken.has(i)) continue;
    try {
      await bind(i);
      return i;
    } catch (e) {
      if (!["EADDRINUSE", "EACCES"].includes(e.code)) throw e;
    }
  }
  throw Error("No safe port is free in the requested range.");
}
export function target(c) {
  return "http://127.0.0.1:" + c.local;
}
export function verify(c, status, host) {
  const address = host + ":" + c.https,
    tcp = status.TCP?.[c.https],
    web = status.Web?.[address];
  const rest = structuredClone(status);
  if (rest.TCP) delete rest.TCP[c.https];
  if (rest.Web) delete rest.Web[address];
  if (rest.AllowFunnel?.[address] === false) delete rest.AllowFunnel[address];
  if (
    c.app !== "poser" ||
    !c.id ||
    host !== c.host ||
    !Number.isInteger(c.https) ||
    !Number.isInteger(c.local) ||
    c.local === c.https ||
    Math.min(c.https, c.local) < 7000 ||
    Math.max(c.https, c.local) > 7999 ||
    tcp?.HTTPS !== true ||
    Object.keys(tcp).length !== 1 ||
    web?.Handlers?.["/"]?.Proxy !== target(c) ||
    Object.keys(web.Handlers).length !== 1 ||
    Object.keys(web.Handlers["/"]).length !== 1 ||
    ports(JSON.stringify(rest)).has(c.https)
  )
    throw Error(
      "Ownership uncertain. Restore the original private route https://" +
        c.host +
        ":" +
        c.https +
        " to " +
        target(c) +
        " after checking Serve status. Keep origin.json to retain photo access.",
    );
}
