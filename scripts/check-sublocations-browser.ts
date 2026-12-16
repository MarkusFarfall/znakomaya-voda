import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { SPOTS } from "../src/game/world";

const root = process.cwd();
const baselineArg = process.argv.indexOf("--baseline");
const baselineRoot = baselineArg >= 0 ? path.resolve(process.argv[baselineArg + 1]) : null;
const output = path.join(root, "docs/evidence");
const bundles = new Map<string, string>();

async function bundle(source: string) {
  const modulePath = (file: string) => JSON.stringify(path.join(source, "src/game", file));
  const result = await build({
    stdin: {
      contents: `
        import { Engine, newSave, migrateSave } from ${modulePath("engine.ts")};
        import { Scene } from ${modulePath("render/scene.ts")};
        import { setFishRenderer } from ${modulePath("fishDraw.ts")};
        import { rng, installCanvasGuards } from ${modulePath("render/util.ts")};
        installCanvasGuards();
        setFishRenderer("2d");
        window.runScene = ({ loc, spot, index, width, height }) => {
          Math.random = rng(81273);
          const canvas = document.querySelector("canvas");
          canvas.width = width; canvas.height = height;
          const save = { ...newSave(), version: 3, location: loc, spot, minutes: 650,
            weather: "clear", weatherQueued: "clear", wind: 0.2,
            waterPosition: { location: loc, x: ((index + 0.75) * 2400) / 7200, heading: 1 } };
          const engine = new Engine(migrateSave(save));
          engine.paused = true;
          const scene = new Scene(); scene.quality = 1;
          let operations = 0;
          const target = canvas.getContext("2d");
          const context = new Proxy(target, {
            get: (object, key) => {
              const value = Reflect.get(object, key, object);
              return typeof value === "function" ? (...args) => { operations++; return value.apply(object, args); } : value;
            },
            set: (object, key, value) => Reflect.set(object, key, value, object),
          });
          for (let frame = 0; frame < 5; frame++) scene.render(context, engine, width, height, 1 / 60);
          operations = 0;
          for (let frame = 0; frame < 3; frame++) scene.render(context, engine, width, height, 1 / 60);
          const result = { loc, spot, width, height, worldWidth: engine.navigation.worldWidth,
            residents: scene.streamedRegions, operations: Math.round(operations / 3),
            localX: engine.navigation.worldWidth === 2400 ? engine.navigation.nx : engine.navigation.nx * 3 - index,
            depth: engine.bedAt(engine.navigation.nx),
            cameraX: scene.cameraX, viewWidth: scene.viewWidth };
          scene.dispose?.();
          if (scene.dispose && scene.streamedRegions.length) throw Error("Ресурсы места не освобождены");
          return result;
        };`,
      resolveDir: source,
      loader: "ts",
    },
    absWorkingDir: source,
    bundle: true, write: false, platform: "browser", format: "iife",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  return result.outputFiles[0].text;
}

async function main() {
  bundles.set("/current.js", await bundle(root));
  if (baselineRoot) bundles.set("/baseline.js", await bundle(baselineRoot));
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (bundles.has(url.pathname)) {
      response.writeHead(200, { "Content-Type": "text/javascript" }).end(bundles.get(url.pathname));
    } else if (/^\/boats\/[a-z_]+\.webp$/.test(url.pathname)) {
      try { response.writeHead(200, { "Content-Type": "image/webp" }).end(await readFile(path.join(root, "public", url.pathname))); }
      catch { response.writeHead(404).end(); }
    } else {
      const script = url.searchParams.has("baseline") ? "/baseline.js" : "/current.js";
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html><html lang="ru"><meta charset="utf-8"><style>body{margin:0;background:#071b23}canvas{display:block}</style><canvas></canvas><script src="${script}"></script></html>`);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;
  const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-swiftshader"] }).catch(async (error: unknown) => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    throw error;
  });
  const page = await browser.newPage({ viewport: { width: 720, height: 760 }, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  interface Metrics { loc: string; spot: string; width: number; height: number; worldWidth: number; residents: number[]; operations: number; localX: number; depth: number; cameraX: number; viewWidth: number }
  const run = (args: { loc: string; spot: string; index: number; width: number; height: number }) => page.evaluate((input) => {
    const harness = window as unknown as { runScene: (value: typeof input) => Metrics };
    return harness.runScene(input);
  }, args);

  try {
    const measurements: Metrics[] = [];
    await page.goto(url);
    for (const [index, spot] of SPOTS.entries()) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        const result = await run({ loc: spot.loc, spot: spot.id, index: index % 3, ...viewport });
        assert.equal(result.worldWidth, 2400);
        assert.deepEqual(result.residents, [index % 3]);
        assert.ok(Number.isFinite(result.depth) && result.depth <= spot.maxDepth);
        assert.ok(result.cameraX >= 0 && result.cameraX + result.viewWidth <= 2400.001);
        measurements.push(result);
      }
    }
    const args = { loc: "bay", spot: "bay_pier", index: 0, width: 720, height: 760 };
    const after = await run(args);
    await page.waitForTimeout(150);
    const afterImage = await page.screenshot();
    let before: Metrics | null = null;
    let beforeImage: Buffer | null = null;
    if (baselineRoot) {
      await page.goto(`${url}/?baseline`);
      await run(args);
      await page.waitForTimeout(250);
      before = await run(args);
      beforeImage = await page.screenshot();
      assert.equal(before.depth, after.depth);
      assert.equal(before.cameraX, after.cameraX);
    }
    assert.deepEqual(errors, []);
    await mkdir(output, { recursive: true });
    const panel = (title: string, color: string, image: Buffer, metrics: Metrics) => `<section><h2 style="color:${color}">${title}</h2><p>Тихая бухта, Старый пирс. 10:50, ясно. Локальная позиция 75%.</p><img src="data:image/png;base64,${image.toString("base64")}"><footer>Мир ${metrics.worldWidth} px / резидентных мест ${metrics.residents.length} / операций Canvas за кадр ${metrics.operations}</footer></section>`;
    await page.setViewportSize({ width: beforeImage ? 1488 : 752, height: 900 });
    await page.setContent(`<html lang="ru"><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;padding:16px;background:#071b23;color:#d7e0d8;font:13px Arial}main{display:flex;gap:16px}section{width:720px;flex-shrink:0}h2{font-size:20px;margin:0 0 8px}p{font-size:12px;margin:0 0 12px;color:#9fb3ab}img{display:block;width:720px;height:760px}footer{padding:14px 0;font-size:12px;color:#d0c29e}</style><main>${beforeImage && before ? panel("ДО: непрерывная акватория", "#f08c86", beforeImage, before) : ""}${panel("ПОСЛЕ: отдельная подлокация", "#94d6ad", afterImage, after)}</main></html>`);
    await page.screenshot({ path: path.join(output, "07-sublocations-before-after.png") });
    await writeFile(path.join(output, "07-sublocations-metrics.json"), JSON.stringify({ viewportsChecked: measurements.length, errors, before, after, measurements }, null, 2) + "\n");
    console.log(JSON.stringify({ viewportsChecked: measurements.length, errors, before, after }, null, 2));
  } finally {
    await browser.close();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});