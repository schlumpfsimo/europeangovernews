// Draws map.svg, Europe in pixels, and prints where the twinkling places are (CITIES in site.js).
// map.svg was corrected by hand once: the lake cut off by the right edge (V95H238V96H239V101H240V140 became V140).
// Run from the repo root, after: npm install --no-save d3-geo topojson-client world-atlas
// Country shapes: Natural Earth (public domain).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { geoAzimuthalEqualArea, geoContains, geoBounds } from 'd3-geo';
import { feature } from 'topojson-client';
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

// ---- outline: walk along the edges between land and sea
const land = (x, y) => x >= 0 && y >= 0 && x < W && y < H && id[y * W + x] > 1, next = new Map();
const edge = (a, b, c, d) => { const k = a + ',' + b; next.set(k, [...(next.get(k) || []), [c, d]]); };
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (land(x, y)){
  if (!land(x, y - 1)) edge(x, y, x + 1, y);
  if (!land(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
  if (!land(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
  if (!land(x - 1, y)) edge(x, y + 1, x, y);
}
let d = '';
for (const [k] of next) while (next.get(k).length){
  let p = k.split(',').map(Number), dir = ''; d += `M${p}`; const start = k;
  do {
    const q = next.get(p.join()).pop(), now = q[0] === p[0] ? 'V' : 'H';
    if (now === dir) d = d.replace(/[VH]\d+$/, ''); d += now + (now === 'V' ? q[1] : q[0]); dir = now; p = q;
  } while (p.join() !== start);
  d += 'z';
}
fs.writeFileSync('map.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges"><path fill="#003399" d="${d}"/></svg>\n`);
const places = { Utrecht:[5.12,52.09], Brno:[16.61,49.2], Konstanz:[9.18,47.66], Dublin:[-6.26,53.35], Berlin:[13.4,52.52], Basel:[7.59,47.56], 'The Hague':[4.3,52.08], Zurich:[8.54,47.37], Venice:[12.33,45.44], Florence:[11.26,43.77], Munich:[11.58,48.14], Brussels:[4.35,50.85] };
console.log(JSON.stringify(Object.values(places).map(p => proj(p).map(Math.floor))), Object.keys(places).join(', '));
