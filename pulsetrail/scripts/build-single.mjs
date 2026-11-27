// Builds PulseTrail into one self-contained HTML file (all JS and CSS inlined),
// for hosts that serve a single page, e.g. a claude.ai Artifact.
// Usage: npm run build:single  ->  dist-single/pulsetrail.html
import { build } from "vite";
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const out = "dist-single/.vite";
process.env.VITE_AUTO_DEMO = "1"; // open with sample data so the first screen isn't empty
await build({ base: "./", logLevel: "warn", build: { outDir: out, emptyOutDir: true } });

const assets = join(out, "assets");
const files = readdirSync(assets);
const css = files.filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(assets, f), "utf8")).join("\n");
const jsFile = files.find((f) => f.endsWith(".js"));
// "</script" inside inlined JS would end the tag early; "<\/script" is equivalent in JS.
const js = readFileSync(join(assets, jsFile), "utf8").replace(/<\/script/gi, "<\\/script");

const html = `<title>PulseTrail</title>
<meta name="theme-color" content="#fc5200">
<style>
${css}
</style>
<div id="root"></div>
<script type="module">
${js}
</script>
`;
mkdirSync("dist-single", { recursive: true });
writeFileSync("dist-single/pulsetrail.html", html);
console.log(`dist-single/pulsetrail.html  ${(html.length / 1024).toFixed(0)} KB`);
