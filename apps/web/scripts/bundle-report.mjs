// Reports what each page sends to the browser after `npm run build`
// (Task 034a, plan D13): first-load JavaScript, CSS and fonts per route,
// gzip-compressed, the way a browser receives them from a typical host.
//
//   node scripts/bundle-report.mjs            # table
//   node scripts/bundle-report.mjs --json     # machine-readable
//
// Next.js 16 no longer prints sizes after a build, so this reads the
// per-page client reference manifests in .next/server/app. Fonts are
// counted per file in .next/static/media; a page downloads only the
// faces it actually uses, so the font total is an upper bound.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";

const NEXT = join(import.meta.dirname, "..", ".next");
const gz = new Map();

function gzipSize(file) {
  if (!gz.has(file))
    gz.set(file, gzipSync(readFileSync(join(NEXT, file))).length);
  return gz.get(file);
}

function walk(dir, found = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (name === "page_client-reference-manifest.js") found.push(path);
  }
  return found;
}

const build = JSON.parse(
  readFileSync(join(NEXT, "build-manifest.json"), "utf8"),
);
const root = build.rootMainFiles;
const rows = [];

for (const file of walk(join(NEXT, "server", "app"))) {
  const sandbox = { globalThis: {} };
  sandbox.globalThis = sandbox;
  runInNewContext(readFileSync(file, "utf8"), sandbox);
  const [key, manifest] = Object.entries(sandbox.__RSC_MANIFEST)[0];
  const route = key.replace(/\/page$/, "") || "/";
  const page = `[project]/app${route === "/" ? "" : route}/page`;
  const js = new Set(root);
  for (const [entry, chunks] of Object.entries(manifest.entryJSFiles)) {
    if (
      entry === page ||
      page.startsWith(entry.replace(/\/(layout|page)$/, "/"))
    ) {
      for (const c of chunks) js.add(c);
    }
  }
  for (const c of manifest.entryJSFiles[page] ?? []) js.add(c);
  const css = new Set(
    (manifest.entryCSSFiles[page] ?? [])
      .filter((c) => !c.inlined)
      .map((c) => c.path),
  );
  const sum = (set) => [...set].reduce((n, f) => n + gzipSize(f), 0);
  rows.push({ route, js: sum(js), css: sum(css) });
}

rows.sort((a, b) => a.route.localeCompare(b.route));
const mediaDir = join(NEXT, "static", "media");
let fonts = [];
try {
  fonts = readdirSync(mediaDir)
    .filter((f) => f.endsWith(".woff2"))
    .map((f) => ({ file: f, bytes: statSync(join(mediaDir, f)).size }));
} catch {
  // No fonts in the build.
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ routes: rows, fonts }, null, 2));
} else {
  const kb = (n) => (n / 1024).toFixed(1).padStart(7);
  console.log("Route".padEnd(36) + "   JS KB  CSS KB  (gzip, first load)");
  for (const r of rows)
    console.log(r.route.padEnd(36) + kb(r.js) + " " + kb(r.css));
  const total = fonts.reduce((n, f) => n + f.bytes, 0);
  console.log(
    `\nFont files (woff2, already compressed): ${fonts.length}, ${kb(total).trim()} KB`,
  );
  for (const f of fonts)
    console.log(
      "  " +
        relative(NEXT, join(mediaDir, f.file)).split(sep).join("/") +
        kb(f.bytes),
    );
}
