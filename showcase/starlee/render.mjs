// PLAYWRIGHT=/path/to/node_modules/playwright/index.mjs node showcase/starlee/render.mjs
// Needs ffmpeg. Pass times in seconds to write still PNGs to ./stills instead.
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT || "playwright");
const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const FPS = 30;
const times = process.argv.slice(2).map(Number);

const browser = await chromium.launch();
// 1.6 x 1280x750 = the forest photo's native 2048x1200.
const page = await browser.newPage({ viewport: { width: 1280, height: 750 }, deviceScaleFactor: 1.6 });
await page.goto(new URL("index.html?t=0", import.meta.url).href);
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((image) => image.decode()));
});
const frame = async (t) => {
  await page.evaluate((time) => window.seek(time), t);
  return page.screenshot();
};

if (times.length) {
  mkdirSync(here("stills"), { recursive: true });
  for (const t of times) {
    await page.evaluate((time) => window.seek(time), t);
    await page.screenshot({ path: here(`stills/${t}.png`) });
  }
} else {
  const mp4 = here("starlee-showcase.mp4");
  const ffmpeg = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-preset", "slow", "-crf", "20",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
    "-movflags", "+faststart", mp4], { stdio: ["pipe", "inherit", "inherit"] });
  const done = once(ffmpeg, "close");
  for (let i = 0; i < 15 * FPS; i++) {
    if (!ffmpeg.stdin.write(await frame(i / FPS))) await once(ffmpeg.stdin, "drain");
  }
  ffmpeg.stdin.end();
  const [code] = await done;
  if (code) throw new Error(`ffmpeg exited ${code}`);
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", mp4, "-filter_complex",
    "fps=15,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
    "-loop", "0", here("starlee-showcase.gif")], { stdio: "inherit" });
}
await browser.close();
