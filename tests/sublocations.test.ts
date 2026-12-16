import assert from "node:assert/strict";
import test from "node:test";
import { Engine, migrateSave, newSave, SAVE_VERSION, type Phase } from "../src/game/engine";
import { SPOT_WORLD_WIDTH } from "../src/game/navigation";
import { localFriendPosition, normalizeSublocationPosition, toWaterPosition } from "../src/game/sublocations";
import { LOCATIONS, SPOTS, spotsOf } from "../src/game/world";
import { sanitizeSave } from "../src/lib/sanitize";
import { terrainView } from "../src/game/render/terrainBackend";

test("прибытие из порта учитывает выбранную подлокацию", () => {
  const save = newSave();
  save.atPort = true;
  const e = new Engine(save);
  const spot = spotsOf("bay")[2];
  assert.equal(e.depart("bay", spot.id, "sail"), true);
  assert.equal(e.s.spot, spot.id);
});

test("повторная миграция не меняет сохранённую подлокацию", () => {
  const spot = spotsOf("bay")[1];
  const save = { ...newSave(), spot: spot.id, localPosition: { spot: spot.id, x: 0.64, heading: -1 as const } };
  const first = migrateSave(save)!;
  const second = migrateSave(JSON.parse(JSON.stringify(first)))!;
  assert.equal(first.spot, spot.id);
  assert.deepEqual(second.localPosition, first.localPosition);
});

test("все 36 мест имеют самостоятельный мир, глубину и границы", () => {
  assert.equal(SPOTS.length, 36);
  for (const spot of SPOTS) {
    const e = new Engine({ ...newSave(), location: spot.loc, spot: spot.id });
    assert.equal(e.s.spot, spot.id);
    assert.equal(e.navigation.worldWidth, SPOT_WORLD_WIDTH);
    assert.equal(e.navigation.left, 0.1);
    assert.equal(e.navigation.right, 0.9);
    assert.ok(e.maxDepth <= spot.maxDepth);
    for (const nx of [0, 0.1, 0.5, 0.9, 1]) assert.ok(e.bedAt(nx) <= spot.maxDepth);
  }
});

test("v3 переводится в v4 одинаково на клиенте и сервере во всех акваториях", () => {
  for (const loc of LOCATIONS) for (const [index, spot] of spotsOf(loc.id).entries()) {
    for (const x of [0.1, 0.3, 0.72, 0.9]) for (const heading of [-1, 1] as const) {
      const raw = { ...newSave(), version: 3, location: loc.id, spot: spotsOf(loc.id)[0].id,
        waterPosition: { location: loc.id, x: ((index + x) * 2400) / 7200, heading },
        localPosition: { spot: "stale", x: 0.5, heading: 1 as const } };
      const client = migrateSave(raw)!;
      const server = sanitizeSave(raw).data;
      assert.equal(client.version, SAVE_VERSION);
      assert.equal(server.version, SAVE_VERSION);
      assert.equal(client.spot, spot.id);
      assert.ok(Math.abs(client.localPosition!.x - x) < 1e-12);
      assert.equal(client.localPosition!.heading, heading);
      assert.deepEqual(server.localPosition, client.localPosition);
      assert.deepEqual(server.waterPosition, client.waterPosition);
      assert.deepEqual(client.cooler, raw.cooler);
      assert.deepEqual(client.codex, raw.codex);
      assert.equal(client.money, raw.money);
    }
  }
});

test("края бывших регионов мигрируют в ближайшую безопасную точку", () => {
  for (const x of [0, 1 / 3, 2 / 3, 1, -5, 9]) {
    const e = new Engine({ ...newSave(), version: 3, waterPosition: { location: "bay", x, heading: -1 } });
    assert.ok(e.navigation.nx >= 0.1 && e.navigation.nx <= 0.9);
    assert.equal(e.navigation.heading, -1);
    assert.equal(e.navigation.moving, false);
  }
});

test("v4 использует локальную позицию, а не устаревшее поле общей воды", () => {
  const spot = spotsOf("bay")[2];
  const raw = { ...newSave(), spot: spot.id, localPosition: { spot: spot.id, x: 0.64, heading: -1 as const },
    waterPosition: { location: "bay" as const, x: 0.1, heading: 1 as const } };
  const client = migrateSave(raw)!;
  assert.equal(client.spot, spot.id);
  assert.equal(client.localPosition!.x, 0.64);
  assert.deepEqual(sanitizeSave(raw).data.localPosition, client.localPosition);
  assert.deepEqual(client.waterPosition, toWaterPosition("bay", client.localPosition!));
});

test("миграция старых сохранений на сервере не пропускает восстановление флота", () => {
  for (const version of [1, 2]) for (const boat of [0, 1, 2, 3, 4]) {
    const raw = { ...newSave(), version, boat, boatsOwned: undefined };
    const direct = migrateSave(raw)!;
    const fromServer = migrateSave(sanitizeSave(raw).data)!;
    assert.equal(fromServer.boat, direct.boat);
    assert.deepEqual(fromServer.boatsOwned, direct.boatsOwned);
  }
});

test("повторное сохранение не накапливает погрешность и не сдвигает лодку", () => {
  const spot = spotsOf("fjord")[2];
  let save = migrateSave({ ...newSave(), location: spot.loc, spot: spot.id,
    localPosition: { spot: spot.id, x: 0.628371, heading: -1 } })!;
  const position = { ...save.localPosition! };
  for (let i = 0; i < 50; i++) {
    save = migrateSave(sanitizeSave(JSON.parse(JSON.stringify(save))).data)!;
    assert.deepEqual(save.localPosition, position);
    assert.equal(save.spot, spot.id);
  }
});

test("повреждённые координаты не обходят границы и одинаково чинятся с обеих сторон", () => {
  for (const localPosition of [null, {}, [], { spot: "foreign", x: 0.7 }, { spot: "bay_pier", x: Infinity }, { spot: "bay_pier", x: -100 }]) {
    const raw = { ...newSave(), localPosition };
    const client = migrateSave(raw)!;
    const server = sanitizeSave(raw).data;
    assert.deepEqual(client.localPosition, server.localPosition);
    assert.ok(client.localPosition!.x >= 0.1 && client.localPosition!.x <= 0.9);
  }
});

test("переходы с выпущенной снастью или в движении не меняют деньги и мир", () => {
  const destination = spotsOf("bay")[1].id;
  for (const phase of ["charging", "casting", "sinking", "waiting", "bite", "fight", "caught"] as Phase[]) {
    const e = new Engine(); e.paused = false; e.phase = phase;
    const before = JSON.stringify(e.s);
    assert.equal(e.moveSpot(destination), false);
    assert.equal(JSON.stringify(e.s), before);
  }
  const e = new Engine(); e.paused = false; e.setNavigationMode(true); e.navigateTo(0.8);
  const before = JSON.stringify(e.s);
  assert.equal(e.moveSpot(destination), false);
  assert.equal(JSON.stringify(e.s), before);
});

test("несуществующее или чужое место не списывает топливо", () => {
  const e = new Engine();
  for (const spot of ["missing", spotsOf("reef")[0].id]) {
    const before = JSON.stringify(e.s);
    assert.equal(e.depart("bay", spot, "sail"), false);
    assert.equal(JSON.stringify(e.s), before);
  }
});

test("порт возвращает в выбранное место и сохраняет прежнюю позицию при возвращении туда же", () => {
  const spot = spotsOf("bay")[2];
  const e = new Engine({ ...newSave(), spot: spot.id, localPosition: { spot: spot.id, x: 0.68, heading: -1 } });
  assert.equal(e.goToPort("home", "sail"), true);
  assert.equal(e.s.atPort, true);
  assert.equal(e.depart("bay", spot.id, "sail"), true);
  assert.equal(e.s.atPort, false);
  assert.equal(e.navigation.nx, 0.68);
  assert.equal(e.navigation.heading, -1);
  assert.equal(e.s.spot, spot.id);
  assert.equal(e.s.flags.filter((flag) => flag === `explored_spot_${spot.id}`).length, 1);
});

test("друзья в соседних местах невидимы, координаты и скорость своего места обратимы", () => {
  for (const loc of LOCATIONS) for (const spot of spotsOf(loc.id)) {
    const global = toWaterPosition(loc.id, { spot: spot.id, x: 0.6, heading: -1 });
    const local = localFriendPosition(spot, global.x, 0.01, 0)!;
    assert.ok(Math.abs(local.x - 0.6) < 1e-12);
    assert.equal(local.velocity, 0.03);
    for (const other of spotsOf(loc.id).filter((entry) => entry.id !== spot.id)) {
      assert.equal(localFriendPosition(other, global.x, 0.01, 0), null);
    }
    assert.equal(localFriendPosition(spot, global.x, 1, 2)!.x, 0.9);
  }
});

test("контракт будущего WebGL ограничен одним местом и чанками по 600 px", () => {
  for (const spot of SPOTS) for (const width of [320, 390, 1440, 7200, NaN]) for (const left of [-100, 0, 500, 2300, Infinity]) {
    const view = terrainView(spot, left, width);
    assert.equal(view.spot, spot);
    assert.equal(view.worldWidth, 2400);
    assert.equal(view.chunkWidth, 600);
    assert.ok(view.viewLeft >= 0 && view.viewLeft + view.viewWidth <= 2400);
    assert.ok(view.visibleChunks.every((id) => id >= 0 && id <= 3));
    assert.ok(view.visibleChunks.length <= 4);
  }
});

test("миграция может использоваться без браузера и не мутирует входные координаты", () => {
  const raw = { ...newSave(), version: 3, waterPosition: { location: "bay" as const, x: 0.55, heading: -1 as const } };
  const before = JSON.stringify(raw);
  normalizeSublocationPosition(raw);
  assert.equal(JSON.stringify(raw), before);
});