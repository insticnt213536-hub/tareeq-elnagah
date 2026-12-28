// Production client bundle for Railway. Bun bundles React, the ported
// legacy UI, the 145-model data file, images, and Tailwind CSS into dist/.
import tailwind from "bun-plugin-tailwind";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
const assets = join(dist, "assets");

await rm(dist, { recursive: true, force: true });
await mkdir(assets, { recursive: true });

const result = await Bun.build({
  entrypoints: [join(root, "client/src/main.tsx")],
  outdir: assets,
  target: "browser",
  format: "esm",
  minify: true,
  sourcemap: "none",
  naming: {
    entry: "[name]-[hash].[ext]",
    chunk: "[name]-[hash].[ext]",
    asset: "[name]-[hash].[ext]",
  },
  plugins: [tailwind],
  define: {
    "process.env.NODE_ENV": '"production"',
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const js = result.outputs.find((output) => output.path.endsWith(".js"));
const css = result.outputs.find((output) => output.path.endsWith(".css"));
if (!js || !css) {
  throw new Error("Client build did not produce both JS and CSS assets");
}

await cp(join(root, "client/public"), dist, { recursive: true });

const template = await readFile(join(root, "client/index.html"), "utf8");
const html = template.replace(
  "<!-- __APP_ASSETS__ -->",
  `<link rel="stylesheet" href="/assets/${basename(css.path)}" />\n    <script type="module" src="/assets/${basename(js.path)}"></script>`,
);
await writeFile(join(dist, "index.html"), html);

console.log(
  `Built client: ${basename(js.path)} (${js.size} bytes), ${basename(css.path)} (${css.size} bytes)`,
);
