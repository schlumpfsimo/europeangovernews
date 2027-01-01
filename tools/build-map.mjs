// Draws europe-map.png and writes the country grid into index.html.
// Run from the repo root, after: npm install --no-save d3-geo topojson-client world-atlas pngjs
// Country shapes: Natural Earth (public domain). Mountain ranges are schematic.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { geoAzimuthalEqualArea, geoContains, geoBounds } from 'd3-geo';
import { feature } from 'topojson-client';
import { PNG } from 'pngjs';
const require = createRequire(import.meta.url);
const topo = require('world-atlas/countries-50m.json');
const W = 240, H = 208;

const EUROPE = ['Russia','Norway','Finland','Iceland','Sweden','United Kingdom','Estonia','Latvia','Denmark','Belarus','Ireland','Lithuania','Germany','Poland','Ukraine','Netherlands','France','Belgium','Czechia','Luxembourg','Slovakia','Romania','Moldova','Austria','Hungary','Switzerland','Italy','Slovenia','Croatia','Serbia','Spain','Bosnia and Herzegovina','Bulgaria','Portugal','Montenegro','Kosovo','Turkey','Albania','North Macedonia','Greece','Cyprus','Malta','Andorra','Liechtenstein','San Marino','Monaco','Vatican City'];
const ALIAS = { 'Bosnia and Herz.':'Bosnia and Herzegovina', 'Macedonia':'North Macedonia', 'N. Cyprus':'Cyprus', 'Vatican':'Vatican City',
  'Åland':'Finland', 'Faeroe Is.':'Denmark', 'Isle of Man':'United Kingdom', 'Jersey':'United Kingdom', 'Guernsey':'United Kingdom' };
const TINY = { Malta:[14.4,35.9], Andorra:[1.55,42.55], Liechtenstein:[9.55,47.15], 'San Marino':[12.45,43.94], Monaco:[7.42,43.74], 'Vatican City':[12.45,41.9], Luxembourg:[6.1,49.75] };

const proj = geoAzimuthalEqualArea().rotate([-12, -52]).fitExtent([[6, 6], [W - 4, H - 6]],
  { type:'MultiPoint', coordinates:[[-24.5,65.5],[28,71.2],[43,56],[34,34.3],[-9.5,37],[-5,35]] });
const shapes = feature(topo, topo.objects.countries).features.map(f => ({ f, name: ALIAS[f.properties.name] || f.properties.name, b: geoBounds(f) }));
const inBox = ([[w, s], [e, n]], x, y) => y >= s && y <= n && (w <= e ? x >= w && x <= e : x >= w || x <= e);

// 0 = sea, 1 = land outside Europe, 2.. = EUROPE index + 2
function idAt(lon, lat){
  const hit = shapes.find(s => inBox(s.b, lon, lat) && geoContains(s.f, [lon, lat]));
  if (!hit) return 0;
  let n = hit.name;
  if (n === 'Russia' && lon > 32 && lon < 36.62 && lat > 44 && lat < 46.2) n = 'Ukraine';     // Crimea
  if (n === 'Turkey'){                                                                       // Thrace only
    const line = lon < 27.3 ? 40 + (lon - 26.1) * 0.5 : 40.6 + (lon - 27.3) * 0.25;
    if (lat < line || lon > 29.1) return 1;
  }
  return EUROPE.indexOf(n) + 2 || 1;
}
const id = new Uint8Array(W * H), LON = [], LAT = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
  const [lon, lat] = proj.invert([x + .5, y + .5]);
  LON.push(lon); LAT.push(lat);
  const v = idAt(lon, lat); id[y * W + x] = v < 1 ? 0 : v;
}
for (const [n, p] of Object.entries(TINY)){
  const [x, y] = proj(p).map(Math.floor);
  if (!id.includes(EUROPE.indexOf(n) + 2)) id[y * W + x] = EUROPE.indexOf(n) + 2;
}

// ---- relief
const hash = (x, y, s) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const sm = t => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j); return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u), lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v) * 2 - 1; };
// [height 0-1, half width in px, points]
const RANGES = [
  [1, 5, [[6.5,44.2],[7,45.8],[9.5,46.5],[12,47],[14.5,47]]], [.75, 3.5, [[-1.5,43],[.5,42.7],[2.3,42.5]]],
  [.7, 4.5, [[19,49.2],[22,48.9],[24.5,47.8],[25.7,46.5],[25.3,45.5],[22.8,45.3]]], [.75, 6, [[6.5,59.5],[8,61.5],[13,64.5],[16,67.5],[20,69.3]]],
  [.55, 3, [[8.8,44.5],[11.5,44],[13.5,42.4],[15.5,40.7],[16.3,39]]], [.6, 4, [[14.5,45.5],[17,44],[19,42.9],[20.8,41.5],[21.3,39.8],[22,38]]],
  [.55, 2.5, [[22.8,43.3],[25,42.8],[27,42.8]]], [.55, 3, [[23.3,42],[24.7,41.7]]], [.55, 3.5, [[-6.5,43],[-4,43.1]]], [.5, 4, [[-6.5,40.3],[-4,40.9]]],
  [.65, 3, [[-4.5,37],[-2.5,37.4]]], [.4, 3.5, [[-1.5,41.5],[-1,40.3]]], [.4, 4, [[2.8,45.2],[3.5,44.5]]], [.4, 3, [[-5,57.3],[-3.8,57]]],
  [.3, 2, [[-2.3,55],[-1.9,53.5]]], [.3, 2, [[-3.7,53],[-3.5,52]]], [.3, 3, [[13,50.5],[16,50.5]]], [.5, 7, [[-19,64.8],[-16.5,64.6]]],
  [.9, 4, [[39.5,43.9],[42.5,43.2],[45,42.6]]], [.7, 4, [[-7,31.5],[-4,33]]], [.5, 5, [[2,35.8],[8,35.8]]], [.55, 6, [[30,37.3],[34,37.3],[38,38]]],
  [.5, 4, [[32,41],[37,40.6],[41,40.6]]], [.5, 2, [[24,35.3],[25,35.2]]], [.5, 1.5, [[9,42.3],[9.1,41.9]]], [.45, 1.5, [[14,37.9],[15,37.8]]],
].map(([h, w, p]) => [h, w, p.map(q => proj(q))]);
const ht = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
  let h = .07 + .05 * noise(x / 9, y / 9, 3);
  for (const [a, w, p] of RANGES) for (let i = 1; i < p.length; i++){
    const [ax, ay] = p[i - 1], [bx, by] = p[i], dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1), d = Math.hypot(x - ax - t * dx, y - ay - t * dy) / w;
    h = Math.max(h, a * Math.exp(-d * d * .8) * (.82 + .3 * noise(x / 2.3, y / 2.3, 5)));
  }
  ht[y * W + x] = h;
}

// distance to the nearest coast, in pixels
const dist = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
  let b = 99; const sea = !id[y * W + x];
  for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++){
    const u = x + i, v = y + j;
    if (u >= 0 && v >= 0 && u < W && v < H && !id[v * W + u] !== sea) b = Math.min(b, Math.hypot(i, j));
  }
  dist[y * W + x] = b;
}

// ---- colour: stepped ramps, ordered dithering, sun from the south-west
const BAYER = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v => (v + .5) / 16);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const ramp = (hex, n = 6, lo = .6, hi = 1.16) => Array.from({ length: n }, (_, i) => rgb(hex).map(c => Math.min(255, c * (lo + (hi - lo) * i / (n - 1)) | 0)));
const R = { pine: ramp('#3f6b34'), oak: ramp('#68923c'), steppe: ramp('#a3a857'), olive: ramp('#a9a05c'), earth: ramp('#cdb077'), lime: ramp('#c9c2b0', 6, .55, 1.12), ash: ramp('#a5a29c', 6, .72, 1.1) };
const SEA = [[1.5,'#e2f4ec'],[2.7,'#78d1c6'],[4.3,'#45b2c2'],[6.5,'#2b92bc'],[9.5,'#2479b0'],[13,'#1e68a3'],[999,'#1a5a94']].map(([d, c]) => [d, rgb(c)]);
const INK = rgb('#2c2a22'), SNOW = rgb('#f8fbfa');
const png = new PNG({ width: W, height: H });
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
  const i = y * W + x, b = BAYER[(y & 3) * 4 + (x & 3)], j = b - .5, me = id[i];
  let c;
  if (!me){
    const d = dist[i] + (dist[i] > 1.5 ? j * 1.8 + noise(x / 7, y / 7, 9) * 1.2 : 0);
    c = SEA.find(s => d < s[0])[1];
    if (dist[i] > 7 && hash(x >> 1, y, 21) > .988) c = rgb('#2d77b0');
  } else {
    const at = (u, v) => ht[clamp(v, 0, H - 1) * W + clamp(u, 0, W - 1)];
    const gx = at(x + 1, y) - at(x - 1, y), gy = at(x, y + 1) - at(x, y - 1), h = ht[i];
    const L = clamp(.58 + (gx * .9 - gy * 1.1) * 1.3 + noise(x / 1.6, y / 1.6, 12) * .13, 0, 1);
    const lat = LAT[i] + noise(x / 8, y / 8, 30) * 1.6 + j * 1.6, lon = LON[i] + j * 4;
    let r = lat > 58.5 ? R.pine : lat > 51 ? (noise(x / 5, y / 5, 31) > .25 + j * .5 ? R.pine : R.oak) : lat > 44.5 ? (lon > 29 ? R.steppe : R.oak) : lat > 41.5 ? R.olive : (noise(x / 4, y / 4, 32) > j ? R.earth : R.olive);
    if (me === 1) r = R.ash;
    else if (h > .4 + j * .16) r = R.lime;
    c = r[clamp(Math.floor(L * (r.length - 1) + b), 0, r.length - 1)];
    if (me > 1 && h > .7 + j * .2 || me > 1 && lat > 60 && h > .58 + j * .2) c = SNOW;
    const nb = (u, v) => u < W && v < H ? id[v * W + u] : me, e = nb(x + 1, y), s = nb(x, y + 1);
    if ((e && e !== me) || (s && s !== me)) c = c.map((v, k) => lerp(v, INK[k], .62) | 0);         // border
    else if (!s) c = c.map(v => v * .62 | 0);                                                      // shaded southern shore
  }
  png.data.set([...c, 255], i * 4);
}
fs.writeFileSync('europe-map.png', PNG.sync.write(png, { colorType: 2 }));

// ---- country grid: runs of <id>:<length>, both base 36
const runs = [];
for (let i = 0, k; i < id.length; i = k){ for (k = i; k < id.length && id[k] === id[i]; k++); runs.push(id[i].toString(36) + ':' + (k - i).toString(36)); }
const html = fs.readFileSync('index.html', 'utf8'), A = '// <map-data>', Z = '// </map-data>';
const a = html.indexOf(A), z = html.indexOf(Z);
if (a < 0 || z < 0) throw new Error('map-data markers missing in index.html');
fs.writeFileSync('index.html', html.slice(0, a) + `${A} written by tools/build-map.mjs\n    const MAP_W = ${W}, MAP_H = ${H};\n    const MAP_NAMES = ${JSON.stringify(EUROPE)};\n    const MAP_RUNS = "${runs.join(',')}";\n    ` + html.slice(z));
console.log('missing:', EUROPE.filter((_, k) => !id.includes(k + 2)), 'runs', runs.length);
