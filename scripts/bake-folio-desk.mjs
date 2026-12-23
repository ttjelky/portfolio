// Рахує падіння предметів на картці Folio й записує його в src/data/folio-desk.json.
// Сайт лише програє готові кадри, тому фізичний рушій до відвідувача не потрапляє.
// Запуск: node scripts/bake-folio-desk.mjs
import Matter from 'matter-js';
import { readFile, writeFile } from 'node:fs/promises';

const { Engine, Bodies, Body, Composite, Vertices } = Matter;
const items = JSON.parse(await readFile(new URL('folio-desk-items.json', import.meta.url), 'utf8'));

// Одиниця довжини — 1/1000 ширини картки. Розкладка «m» — для вузьких екранів (вища картка).
const LAYOUTS = {
  d: { height: 562.5, scale: 0.6, drop: ['paper', 'mug', 'camera', 'synth', 'tulips', 'eraser', 'terrier', 'cursor', 'sunburst'] },
  m: { height: 900, scale: 1.02, drop: ['camera', 'mug', 'eraser', 'synth', 'tulips', 'cursor'] },
};
const STEP = 1000 / 60;
const EVERY = 3; // зберігаємо кожен третій кадр (50 мс)
const STEPS = 210;

function build(name, s) {
  const { outline } = items[name];
  const parts = outline.map((poly) => {
    const vertices = poly.map(([x, y]) => ({ x: x * s, y: y * s }));
    return Body.create({ vertices, position: Vertices.centre(vertices) });
  });
  const material = { friction: 0.35, frictionStatic: 0.6, frictionAir: 0.008, restitution: 0.28, density: 0.001 };
  const body = parts.length > 1 ? Body.create({ parts, ...material }) : (Body.set(parts[0], material), parts[0]);
  return { name, body, centre: { ...body.position } };
}

function run({ height, scale, drop }, seed) {
  Matter.Common._nextId = 0;
  Matter.Common._seed = seed;
  let state = seed * 7919 + 13;
  const rnd = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const engine = Engine.create({ positionIterations: 14, velocityIterations: 10 });
  engine.gravity.y = 1.1;
  const wall = { isStatic: true, friction: 0.2 };
  Composite.add(engine.world, [
    Bodies.rectangle(500, height + 300, 2200, 600, { isStatic: true, friction: 0.6 }),
    Bodies.rectangle(-300, 0, 600, 6000, wall),
    Bodies.rectangle(1300, 0, 600, 6000, wall),
  ]);
  // випадковий порядок місць зліва направо, падають по черзі
  const slots = drop.map((_, i) => i).sort(() => rnd() - 0.5);
  const things = drop.map((name, i) => {
    const t = build(name, scale);
    const half = (items[name].w * scale) / 2;
    const x = ((slots[i] + 0.5) / drop.length) * 1000 + (rnd() - 0.5) * 50;
    Body.setPosition(t.body, { x: Math.min(996 - half, Math.max(4 + half, x)), y: -130 * scale - i * 105 });
    Body.setAngle(t.body, (rnd() - 0.5) * 1.2);
    Body.setAngularVelocity(t.body, (rnd() - 0.5) * 0.07);
    return t;
  });
  Composite.add(engine.world, things.map((t) => t.body));
  const frames = things.map(() => []);
  for (let i = 0; i <= STEPS; i++) {
    if (i % EVERY === 0) {
      things.forEach((t, k) => {
        const { position: p, angle } = t.body;
        frames[k].push([Math.round(p.x - t.centre.x), Math.round(p.y - t.centre.y), Math.round((angle * 1800) / Math.PI)]);
      });
    }
    Engine.update(engine, STEP);
  }
  const top = Math.min(...things.map((t) => t.body.bounds.min.y));
  const speed = Math.max(...things.map((t) => t.body.speed + t.body.angularSpeed * 40));
  // картки-фото мають лежати обличчям догори, а не догори дриґом
  const flipped = things.filter((t) => Math.cos(t.body.angle) < 0.35).length;
  const inside = things.every((t) => t.body.bounds.min.x > -4 && t.body.bounds.max.x < 1004);
  return { score: (height - top) / 100 + flipped * 4 + speed * 20 + (inside ? 0 : 50), things, frames };
}

const out = { step: STEP * EVERY };
for (const [key, layout] of Object.entries(LAYOUTS)) {
  let best;
  for (let seed = 1; seed <= 400; seed++) {
    const r = run(layout, seed);
    if (!best || r.score < best.score) best = { ...r, seed };
  }
  out[key] = Object.fromEntries(
    best.things.map((t, i) => {
      const u = (n) => Math.round(n * layout.scale * 10) / 10;
      return [t.name, { w: u(items[t.name].w), h: u(items[t.name].h), ox: Math.round(t.centre.x), oy: Math.round(t.centre.y), frames: best.frames[i].flat() }];
    }),
  );
  console.log(key, 'seed', best.seed, 'score', best.score.toFixed(2));
}
const json = JSON.stringify(out);
await writeFile(new URL('../src/data/folio-desk.json', import.meta.url), json + '\n');
console.log((json.length / 1024).toFixed(1), 'KB');
