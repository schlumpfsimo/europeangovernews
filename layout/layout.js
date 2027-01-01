'use strict';
// Used by index.html (contributors) and editors.html (editors; not linked from anywhere).
// Everything here runs in the browser. Nothing is sent: see the Content-Security-Policy in both pages.
const $ = id => document.getElementById(id);
const on = (id, type, fn) => $(id)?.addEventListener(type, fn);   // each page has only some of the controls
const MAX_SIDE = 1800, PRINT_SIDE = 3508,  QUALITY = .82, MAIL_LIMIT = 18e6;

function h(tag, cls, ...kids){ const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }
let sayTimer;
function say(text, bad){ clearTimeout(sayTimer); $('status').textContent = text; $('status').classList.toggle('bad', !!bad); if (!text.endsWith('…')) sayTimer = setTimeout(() => { $('status').textContent = ''; }, bad ? 12000 : 6000); }

// ---------------------------------------------------------------- data
// photo:  { data: JPEG as a data URL, url, w, h, caption }
// block:  { t:'p' | 'h', text }  or  { t:'img', f: photo, size: columns it spans }
// photos: the ones not placed in the text; they go on collage pages
// acquis: short things to share, collected from everyone on common pages
const SECTIONS = ['State of the Union', 'Recipe', 'Film', 'Travel', 'Book', 'Music'];   // all but the first are extras: blue pages
const COMMON = 'Common Market';                        // the shared page with one-liners
const isExtra = p => p.section !== SECTIONS[0];
const newPart = () => ({ section:SECTIONS[0], title:'', subtitle:'', author:'', titleSize:100, titleSpace:0, side:'', blocks:[], columns:3, perPage:4, photos:[], acquis:[] });
const SPECIALS = { coverPhoto:'Cover photo', pagePhoto:'Full-page photo', grolschPhoto:'Grolsch of the month', musicPhoto:'United in Music', statPhoto:'quarterly', backPhoto:'ADVERTISMENT' };
const eachSpecial = (o, fn) => Object.fromEntries(Object.keys(SPECIALS).map(k => [k, o[k] ? fn(o[k]) : null]));
const newIssue = () => ({ no:'', date:'', imprint:'', birthdays:'', ...eachSpecial({}), editorial:{ ...newPart(), title:'Editorial' }, parts:[] });
let draft = newPart(), issue = newIssue();
const view = document.body.dataset.view;              // 'contribute' or 'editor'
let editing = null;                                   // the part open on the editor page
const current = () => view === 'contribute' ? draft : editing;

const toBase64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const packPhoto = f => f && { caption:f.caption, data:f.data };
function packPart(p){
  const photos = [], blocks = [];
  for (const f of p.photos) photos.push(packPhoto(f));
  for (const b of p.blocks) blocks.push(b.t === 'img' ? { t:'img', size:b.size, photo: packPhoto(b.f) } : { t:b.t, text:b.text });
  return { section:p.section, title:p.title, subtitle:p.subtitle, author:p.author, titleSize:p.titleSize, titleSpace:p.titleSpace, side:p.side, columns:p.columns, perPage:p.perPage, blocks, photos, acquis: p.acquis.filter(a => a.title.trim() || a.text.trim()) };
}
// files come from other people: accept only what we know, as plain text and JPEG data
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const int = (v, a, b, d) => Number.isInteger(v) && v >= a && v <= b ? v : d;
async function unpackPart(o){
  if (!o || typeof o !== 'object') throw new Error('not a contribution');
  const list = v => Array.isArray(v) ? v.slice(0, 5000) : [];
  const p = { ...newPart(), section:SECTIONS.includes(o.section) ? o.section : SECTIONS[0], title:str(o.title, 300), subtitle:str(o.subtitle, 500), author:str(o.author, 200), titleSize:int(o.titleSize, 40, 200, 100), titleSpace:int(o.titleSpace, -10, 20, 0), side:str(o.side, 5000), columns:int(o.columns, 1, 3, 3), perPage:int(o.perPage, 1, 9, 4) };
  for (const a of list(o.acquis)) if (a) p.acquis.push({ title:str(a.title, 300), text:str(a.text, 1e5) });
  if (!Array.isArray(o.blocks)){                       // first version of the format
    const old = []; for (const f of list(o.photos)) old.push({ ...await unpackPhoto(f), place:f.place, after:int(f.after, 0, 99999, 0) });
    return fromOld({ ...p, text:str(o.text, 2e6), photos:old });
  }
  for (const f of list(o.photos)) p.photos.push(await unpackPhoto(f));
  for (const b of list(o.blocks)) if (b && b.t === 'img') p.blocks.push({ t:'img', f: await unpackPhoto(b.photo), size:int(b.size, 1, 3, 1) });
    else if (b) p.blocks.push({ t:b.t === 'h' ? 'h' : 'p', text:str(b.text, 2e5) });
  return p;
}
// the first version kept one long text, with # for subtitles, and a paragraph number for each photo
function fromOld({ text, photos, ...p }){
  const t = text.replace(/\r/g, '').split(/\n[ \t]*\n+/).flatMap(b => b.split(/\n(?=#)|(?<=^#[^\n]*)\n/m)).map(x => x.trim()).filter(Boolean), blocks = [];
  const bare = ({ place, after, ...f }) => f;
  for (let i = 0; i <= t.length; i++){
    for (const f of photos) if (f.place === 'text' && Math.min(f.after, t.length) === i) blocks.push({ t:'img', f:bare(f), size:1 });
    if (i < t.length) blocks.push(/^#+\s/.test(t[i]) ? { t:'h', text:t[i].replace(/^#+\s+/, '') } : { t:'p', text:t[i] });
  }
  return { ...p, blocks, photos: photos.filter(f => f.place !== 'text').map(bare) };
}
async function unpackPhoto(f){
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(f && f.data);
    if (!m) throw new Error('unreadable photo');
    const blob = toBlob(m[0]);
    const bmp = await createImageBitmap(blob);        // also proves that it really is a picture
    const out = photo(m[0], bmp.width, bmp.height, str(f.caption, 1000));
    bmp.close();
    return out;
}
function photo(data, w, h, caption = ''){ return { data, url: URL.createObjectURL(toBlob(data)), w, h, caption }; }

const JPEG = 'data:image/jpeg;base64,', toBlob = data => new Blob([Uint8Array.from(atob(data.slice(JPEG.length)), c => c.charCodeAt(0))], { type:'image/jpeg' });
// not toBlob: the browser may drop a canvas, and with it the photo, before toBlob answers
function toJpeg(canvas, quality){
  const d = canvas.toDataURL('image/jpeg', quality); if (!d.startsWith(JPEG)) throw new Error('unreadable');
  return d;
}

// redrawing a photo keeps only its pixels: place, time and camera details are gone
async function readPhoto(file, side = MAX_SIDE){
  const bmp = await createImageBitmap(file, { imageOrientation:'from-image' });
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return photo(toJpeg(c, QUALITY), c.width, c.height);
}

// ---------------------------------------------------------------- draft kept in this browser
const db = new Promise(ok => { try { const r = indexedDB.open('egn-layout', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
async function store(mode, fn){
  const d = await db; if (!d) return;
  return new Promise(ok => { const t = d.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => { say('The draft could not be kept in this browser. Save it as a file.', true); ok(); }; });
}
const noUrl = f => { if (!f) return null; const { url, ...rest } = f; return rest; };
const withUrl = f => f ? { ...f, url: URL.createObjectURL(toBlob(f.data)) } : null;
// drafts from before kept photos as blobs
async function freshen(p){ for (const f of [...p.photos, ...(p.blocks || []).map(b => b.f)]) if (f && !f.data) f.data = await toBase64(f.blob), delete f.blob; return p; }
const bare = p => ({ ...p, photos: p.photos.map(noUrl), blocks: p.blocks.map(b => b.t === 'img' ? { ...b, f: noUrl(b.f) } : b) });
const keep = () => view === 'contribute'
  ? store('readwrite', s => s.put(bare(draft), 'draft'))
  : store('readwrite', s => s.put({ ...issue, ...eachSpecial(issue, noUrl), editorial: bare(issue.editorial), parts: issue.parts.map(bare) }, 'issue'));
const wake = p => p.blocks ? { ...newPart(), ...p, photos: p.photos.map(withUrl), blocks: p.blocks.map(b => b.t === 'img' ? { ...b, f: withUrl(b.f) } : b) }
  : fromOld({ ...newPart(), ...p, photos: p.photos.map(withUrl) });

// ---------------------------------------------------------------- paper
// pasted text: paragraphs are divided by empty lines, or else every line is one
function paragraphs(text){
  const t = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim(); if (!t) return [];
  const gaps = /\n[ \t]*\n/.test(t);
  return t.split(gaps ? /\n(?:[ \t]*\n)+/ : /\n/).map(x => {
    const lines = x.split('\n').map(l => l.trim());
    const wrapped = lines.length > 1 && lines.slice(0, -1).every(l => l.length >= 55 && l.length <= 80);   // broken by a mail program
    return lines.join(wrapped ? ' ' : '\n').trim();
  }).filter(Boolean);
}

const NS = 'http://www.w3.org/2000/svg';
function svg(cls, box, shapes){
  const e = document.createElementNS(NS, 'svg'); e.setAttribute('viewBox', box); e.setAttribute('class', cls); e.setAttribute('aria-hidden', 'true');
  for (const [points, x, y] of shapes){ const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', points); p.setAttribute('transform', `translate(${x} ${y})`); p.setAttribute('fill', '#ffcc00'); e.append(p); }
  return e;
}
const ADDRESS = ['everythingnothingistitute', 'gmail.com'].join('@');
const MOTTO = 'in distantia concordia';
const inIssue = t => view === 'editor' ? t : '';
// the twelve stars from the logo, for the header; the same drawing as brand/egn-stars-blue.svg
const STARS = 'M554.8 48 557 68 583.2 63.7 557 84.2 554.7 106.2 536.3 98.9 508.7 116.9 523.5 91.9 508.7 80.9 536.3 72.8ZM113.4 149.8 115.6 169.7 141.8 165.5 115.6 185.9 113.3 208 94.9 200.7 67.3 218.6 82.1 193.6 67.4 182.6 94.9 174.5ZM460.8 36 462.7 53.2 485.3 49.5 462.7 67.1 460.7 86.1 444.9 79.9 421.1 95.3 433.8 73.8 421.2 64.3 444.9 57.3ZM187.3 99.1 189.2 116.2 211.7 112.6 189.2 130.2 187.2 149.2 171.3 142.9 147.6 158.3 160.3 136.8 147.7 127.4 171.4 120.4ZM366.1 45 367.9 61.1 389 57.6 367.8 74.2 366 92 351.1 86.1 328.8 100.6 340.8 80.4 328.9 71.5 351.1 64.9ZM274.3 66.1 276.1 82.2 297.3 78.8 276.1 95.3 274.3 113.1 259.4 107.2 237.1 121.7 249.1 101.6 237.1 92.7 259.4 86.1ZM575.9 113.8 578.7 139.5 612.5 134 578.7 160.4 575.7 188.9 551.9 179.5 539.8 187.3 542.6 186.9 505.1 216.2 501.8 247.7 475.5 237.3 436 262.9 457.2 227.2 452.8 223.9 418.2 251 414.8 283.8 387.4 272.9 346.5 299.5 368.5 262.5 353.3 251.2 326.5 272.2 323 304.9 295.7 294.1 254.8 320.6 276.8 283.6 254.9 267.3 295.8 255.3 323.2 218.6 326.5 248.2 356.4 243.3 387.5 234.1 414.9 197.5 418.2 227 450 221.8 436.1 211.5 475.6 199.8 502 164.5 505.2 193 523.8 190 535.5 170.4 516.4 156.2 552 145.7ZM228.5 227.6 231.6 256.1 269 250 231.6 279.2 228.3 310.8 202 300.3 162.5 325.9 183.7 290.3 162.6 274.5 202 262.9ZM134.5 215.6 137.3 241.3 171.1 235.8 137.3 262.2 134.3 290.6 110.6 281.2 75 304.4 94.1 272.1 75 257.9 110.6 247.4Z';
function logo(){
  const e = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); e.setAttribute('viewBox', '67.3 36.0 545.2 289.9'); e.setAttribute('class', 'logo'); e.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', STARS); e.append(p); return e;
}
const art = (name, cls, alt) => { const i = h('img', cls); i.src = `../brand/${name}.svg`; i.alt = alt; return i; };
for (const n of ['egn-cover', 'egn-logo', 'egn-logo-on-blue']) new Image().src = `../brand/${n}.svg`;      // fetched now, for working offline
const meta = (label = '') => h('div', 'meta', h('span', 'sec', label), logo(), h('span', '', inIssue([issue.no && 'Issue ' + issue.no, issue.date].filter(Boolean).join(', '))));
const foot = () => h('div', 'foot', h('span', '', 'European Governews', h('i', '', MOTTO)), h('span', 'no'), h('span', 'next'));
function preamble(){
  return h('div', 'pre', ...[['RESOLVED', ' to uphold the bonds of friendship that overcome all frontiers,'], ['DETERMINED', ' to preserve the ties forged through tears, laughter, and Grolsch,'], ['IN VIEW', ' of further steps to be taken in order to advance Friendship integration,'], ['HAVE DECIDED', ' to establish European Governews and to this end are publishing a common paper.']].map(([a, b]) => h('p', '', h('strong', '', a), b)));
}
const produced = () => h('p', '', h('strong', '', 'European Governews'), ' is produced and distributed by the ', h('strong', '', 'Everything and Nothing Istitute Publishing Division'));
// label = section name; extras and the shared page are blue
function sheet(label){
  const body = h('div', 'body'), s = h('div', 'sheet' + (SECTIONS.indexOf(label) > 0 || label === COMMON ? ' blue' : ''), meta(label), body, foot());
  $('measure').append(s);
  return { s, body };
}
// ---- big titles
// Optical alignment: a line is placed by the visible edge of its first letter, not by the letter's box. Round and
// slanted letters then go a little past the edge, because they look inset otherwise. Values in parts of the type size.
const OVERHANG = { ...Object.fromEntries([...'CGOQScdeoqgÇÖÓÔØœŒ'].map(c => [c, .014])), ...Object.fromEntries([...'TVWYvwyAXJ'].map(c => [c, .01])), ...Object.fromEntries([..."'\"«»„“”‘’"].map(c => [c, .05])) };
const pen = document.createElement('canvas').getContext('2d');
function edge(text){ pen.font = '900 200px "EGN Big"'; return pen.measureText(text[0]).actualBoundingBoxLeft / 200 - (OVERHANG[text[0]] || 0); }
function wordWidths(words, space){                     // in parts of the type size
  const box = h('div', 'sheet', ...words.map(w => h('span', 'word', w))); $('measure').append(box);
  for (const e of box.children) e.style.letterSpacing = space + 'em';
  const w = [...box.children].map(e => e.getBoundingClientRect().width / 200); box.remove(); return w;
}
// The lines are broken evenly, and the size is the largest that fits. Line breaks typed in the title are kept.
function big(text, { max = 66, size = 100, space = 0, width = 181, lines = 3 } = {}){
  const track = -.045 + space / 200, GAP = .34 + track, full = width / 25.4 * 72, fixed = text.trim().split(/\s*\n\s*/), el = h('h1');
  const rows = fixed.map(l => { const words = l.split(/\s+/); return { words, w: wordWidths(words, track) }; });
  const len = (w, a, b) => w.slice(a, b).reduce((x, y) => x + y, 0) + GAP * (b - a - 1);
  const wrap = ({ words, w }, pt) => {                  // fewest lines, then the most even ones
    const room = full / pt, n = words.length, best = [{ k:0, bad:0 }];
    for (let b = 1; b <= n; b++) for (let a = 0; a < b; a++){
      const l = len(w, a, b); if (l > room || !best[a]) continue;
      const k = best[a].k + 1, bad = best[a].bad + (room - l) ** 2; if (!best[b] || k < best[b].k || (k === best[b].k && bad < best[b].bad)) best[b] = { k, bad, a };
    }
    if (!best[n]) return null;
    const out = []; for (let b = n; b; b = best[b].a) out.unshift(words.slice(best[b].a, b).join(' ')); return out;
  };
  const set = pt => { const all = rows.map(x => wrap(x, pt)); return all.every(Boolean) ? all.flat() : null; };
  const allowed = Math.max(lines, fixed.length); let pt = max, got;
  for (; pt > 16; pt--){ got = set(pt); if (got && got.length <= allowed) break; }
  if (size !== 100){ let p = Math.round(pt * size / 100), g = set(p); while (!g && p > 10) g = set(--p); if (g){ pt = p; got = g; } }
  el.style.fontSize = pt + 'pt'; el.style.letterSpacing = track + 'em';
  el.append(...(got || fixed).map(l => { const e = h('span', 'line', l); e.style.marginLeft = (l ? edge(l) : 0) + 'em'; return e; }));
  return el;
}
const oneLine = t => t.trim().replace(/\s+/g, ' ');
function lead(f){ const img = h('img'); img.src = f.url; img.alt = f.caption; const fig = h('figure', 'lead', img); if (f.caption) fig.append(h('figcaption', '', f.caption)); return fig; }
const masthead = (text, options) => { const e = big(text, options); e.classList.add('mast'); return e; };
function cover(){                                      // with a cover photo the stars move to the corner
  const f = issue.coverPhoto, tiny = h('div', 'tiny', h('p', '', inIssue(issue.no && 'Issue ' + issue.no)), h('p', '', issue.date), h('p', '', MOTTO));
  const s = h('div', 'sheet cover' + (f ? ' photo' : ''), ...(f ? [logo(), masthead('European\nGovernews', { max:110 }), lead(f)] : [art('egn-cover', 'art', 'European Governews')]), tiny);
  $('measure').append(s); return s;
}
function photoPage(f){ const e = lead(f), s = h('div', 'sheet full' + (f.caption ? ' said' : ''), e); $('measure').append(s); return s; }
// rows: [title, author, page, kind]; extras are set lighter and say what they are
function contents(rows){
  const { s, body } = sheet(''), list = h('div', 'toc', ...rows.map(([t, a, n, kind]) => h('div', 'entry' + (kind ? ' extra' : ''), h('span', 'pg', String(n)), h('div', '', h('strong', '', t), a && h('span', 'from', 'by ' + a)), h('span', 'kind', kind))));
  body.append(h('div', 'head', big('In this issue')), list, h('div', 'info', preamble(), h('div', 'fine', art('egn-logo', 'full', 'EGN'), produced(), h('p', 'lines', issue.imprint), h('p', '', ADDRESS))));
  for (let pt = 21; pt > 9 && list.scrollHeight > list.clientHeight + 1; pt--) list.style.fontSize = pt + 'pt';
  return s;
}
function back(){
  const s = h('div', 'sheet back' + (issue.backPhoto ? ' photo' : ''), art('egn-logo-on-blue', 'full', 'EGN'), masthead('in distantia\nconcordia', { max: issue.backPhoto ? 62 : 92 }), ...(issue.backPhoto ? [h('div', 'ad', h('p', '', 'ADVERTISMENT'), lead(issue.backPhoto))] : []),
    h('div', 'low', produced(), h('p', '', issue.date)), foot());
  $('measure').append(s); return s;
}
function figure(f, width){
  const img = h('img'); img.src = f.url; img.alt = f.caption; img.style.width = width + 'mm'; img.style.height = width * f.h / f.w + 'mm';
  const fig = h('figure', '', img); if (f.caption) fig.append(h('figcaption', '', f.caption));
  return fig;
}
// Pour items into columns and pages. An item is { make, ref, wide }; make(rest) builds the element, with only
// the rest of the text when a paragraph was split. Wide photos stand at the top or bottom of their page, as in a
// newspaper: when one turns up, the page is filled again with room kept for it.
const MM = 96 / 25.4;
const rowsOf = el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
// where to split a paragraph: at least two lines on either side (0 = do not split here)
function tidy(el, t, lo, must){
  el.textContent = t.join(''); const all = rowsOf(el); el.textContent = t.slice(0, lo).join('').trimEnd(); let kept = rowsOf(el);
  if (must && all < 4) return lo;
  const want = all - kept < 2 ? kept - 1 : kept;
  if (want < 2) return must ? lo : 0;
  while (lo > 1 && rowsOf(el) > want) el.textContent = t.slice(0, --lo).join('').trimEnd();
  return lo;
}
function stretch(el){                                  // justify the last line only when it is nearly full anyway
  const range = document.createRange(); range.setStart(el.firstChild, el.firstChild.length - 1); range.setEnd(el.firstChild, el.firstChild.length);
  const b = el.getBoundingClientRect(); if (b.right - range.getBoundingClientRect().right < b.width * .2) el.classList.add('cut');
}
function fillColumns(items, { i, rest }, cols, taken){
  let k = 0;
  const fits = () => cols[k].scrollHeight <= cols[k].clientHeight + 1;
  while (i < items.length){
    const it = items[i];
    if (it.wide){ if (!taken.has(it)) return { i, rest, hit:it, top: !k && !cols[0].childElementCount }; i++; continue; }
    const el = it.make(rest); el.ref = it.ref;
    for (;;){
      const col = cols[k], empty = !col.childElementCount;
      col.append(el);
      const lonely = el.tagName === 'H2' && !empty && col.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom < 12 * MM;
      if (!lonely && (fits() || (empty && col.full && el.tagName !== 'P'))){ i++; rest = null; break; }
      if (el.tagName === 'P'){
        const all = el.textContent, t = all.split(/(\s+)/); let lo = 0, hi = t.length;
        while (lo < hi - 1){ const m = (lo + hi) >> 1; el.textContent = t.slice(0, m).join(''); if (fits()) lo = m; else hi = m; }
        if (empty && col.full && !lo) lo = 1;
        if (lo > 6 || (lo && empty)){
          lo = tidy(el, t, lo, empty && col.full);
          if (!lo){ el.textContent = all; el.remove(); if (++k === cols.length) return { i, rest }; continue; }
          el.textContent = t.slice(0, lo).join('').trimEnd(); rest = t.slice(lo).join('').trimStart() || null;
          if (rest) stretch(el); else i++;
          if (++k === cols.length) return { i, rest };
          break;
        }
        el.textContent = all;
      }
      el.remove(); if (++k === cols.length) return { i, rest };
    }
  }
  return { i, rest };
}
// last page of a text: find the lowest height at which it still fits, so that the columns end level
function balance(items, from, cols, taken, tops, H){
  const fill = height => {
    cols.forEach((c, k) => { c.replaceChildren(); c.full = false; c.style.alignSelf = 'flex-start'; c.style.height = Math.max(0, height - tops[k]) + 'px'; });
    return fillColumns(items, from, cols, taken).i >= items.length && cols.every(c => c.scrollHeight <= c.clientHeight + 1);
  };
  let lo = 0, hi = Math.ceil(H);
  if (!fill(hi)){ cols.forEach((c, k) => { c.replaceChildren(); c.full = !tops[k]; }); fillColumns(items, from, cols, taken); return; }
  while (hi - lo > 2){ const m = (lo + hi) >> 1; if (fill(m)) hi = m; else lo = m; }
  fill(hi);
}
function pour(items, columns, label, head){
  const sheets = [], taken = new Set(), GAP = 6, colW = (182 - GAP * (columns - 1)) / columns; let at = { i:0, rest:null }, carry = [];
  do {
    const first = !sheets.length, tops = carry, bottoms = []; carry = [];
    for (;;){
      const { s, body } = sheet(label), cols = h('div', 'cols');
      if (first && head) body.append(head);
      const list = Array.from({ length:columns }, () => h('div', 'col')), used = { top:list.map(() => 0), bottom:list.map(() => 0) };
      cols.append(...list); body.append(cols);
      const H = cols.clientHeight, room = () => Math.min(...list.map((_, k) => H - used.top[k] - used.bottom[k]));
      const stand = (it, side) => {                    // top photos start at the left, bottom ones end at the right
        const from = side === 'top' ? 0 : columns - it.wide, f = it.make(), under = used[side].slice(from, from + it.wide), off = Math.max(...under);
        f.ref = it.ref; f.classList.add('wide'); cols.append(f);
        const space = it.wide * colW + GAP * (it.wide - 1), w = f.getBoundingClientRect().width / MM;
        f.style.left = from * (colW + GAP) + Math.max(0, space - w) / 2 + 'mm'; f.style[side] = off + 'px';
        const end = off + f.getBoundingClientRect().height + 5 * MM; for (let k = from; k < from + it.wide; k++) used[side][k] = end;
        return f;
      };
      tops.forEach(it => stand(it, 'top')); bottoms.forEach(it => stand(it, 'bottom'));
      if (tops.length > 1 && room() < 0){ carry.unshift(tops.pop()); s.remove(); continue; }
      list.forEach((c, k) => { c.style.marginTop = used.top[k] + 'px'; c.style.marginBottom = used.bottom[k] + 'px'; c.full = !(first && head) && !used.top[k] && !used.bottom[k]; });
      const end = fillColumns(items, at, list, taken);
      if (!end.hit){
        if (columns > 1 && end.i >= items.length && !carry.length && !bottoms.length) balance(items, at, list, taken, used.top, H);
        at = end; sheets.push(s); break;
      }
      // room for this wide photo here? otherwise it opens the next page
      const side = end.top ? 'top' : 'bottom', alone = !tops.length && !bottoms.length && end.top; stand(end.hit, side);
      const left = room(); s.remove(); taken.add(end.hit);
      if (left < (alone ? 0 : 45 * MM)) carry.push(end.hit); else (end.top ? tops : bottoms).push(end.hit);
    }
  } while (at.i < items.length || carry.length);
  return sheets;
}
// arrange photos in rows that fill the page with as little waste as possible
function collage(photos, label, head){
  const { s, body } = sheet(label), box = h('div', 'collage'); if (head) body.append(head); body.append(box);
  const W = 182, H = Math.max(60, box.getBoundingClientRect().height * 25.4 / 96 - 1), GAP = 4, n = photos.length, ar = photos.map(f => Math.min(4, Math.max(.3, f.w / f.h)));
  let best = null;
  for (let bits = 0; bits < 1 << (n - 1); bits++){
    const rows = [[0]]; for (let i = 1; i < n; i++) bits >> (i - 1) & 1 ? rows.push([i]) : rows.at(-1).push(i);
    const hs = rows.map(r => (W - GAP * (r.length - 1)) / r.reduce((a, i) => a + ar[i], 0));
    const caps = rows.filter(r => r.some(i => photos[i].caption)).length * 6, room = H - GAP * (rows.length - 1) - caps, sum = hs.reduce((a, b) => a + b, 0), k = Math.min(1, room / sum);
    const spread = Math.max(...hs) / Math.min(...hs), score = k * k * sum / room - .05 * spread;
    if (!best || score > best.score) best = { score, rows, hs, sum };
  }
  let k = 1;
  const figs = best.rows.map(r => r.map(i => figure(photos[i], 10)));
  figs.forEach(r => box.append(h('div', 'crow', ...r)));
  const size = stretch => figs.forEach((r, y) => r.forEach((fig, x) => {
    const w = best.hs[y] * ar[best.rows[y][x]] * k; fig.style.width = w + 'mm'; fig.firstChild.style.width = w + 'mm'; fig.firstChild.style.height = best.hs[y] * k * stretch + 'mm';
  }));
  let room = H;
  for (let t = 0; t < 5; t++){                          // captions grow as photos shrink, so settle step by step
    size(1);
    const caps = figs.reduce((a, r) => a + Math.max(...r.map(f => f.children[1] ? f.children[1].getBoundingClientRect().height * 25.4 / 96 : 0)), 0);
    room = Math.max(40, H - GAP * (figs.length - 1) - caps - 1);
    const nk = Math.min(1, room / best.sum); if (nk >= k) break; k = nk;
  }
  size(Math.max(1, Math.min(1.12, room / (best.sum * k))));
  return s;
}
function partSheets(p){
  const editorial = p === issue.editorial, label = editorial ? 'Editorial' : p.section;
  const colW = (182 - 6 * (p.columns - 1)) / p.columns;
  const out = p.blocks.filter(b => b.t === 'img' || b.text.trim()).map(b => {
    if (b.t !== 'img') return { ref:b, make: rest => h(b.t === 'h' ? 'h2' : 'p', '', rest ?? b.text.trim()) };
    const span = Math.min(b.size, p.columns), w = span * colW + 6 * (span - 1), ratio = b.f.w / b.f.h;
    const fw = Math.min(w, (span > 1 ? 135 : 110) * ratio);
    return { ref:b, wide: span > 1 && span, make: () => { const f = figure(b.f, fw); f.style.width = fw + 'mm'; return f; } };
  });
  if (!out.length && !p.photos.length && !p.title.trim() && p.acquis.some(a => a.title.trim() || a.text.trim())) return [];      // only something to share
  if (editorial && issue.grolschPhoto) out.push(...titled('Grolsch of the month', issue.grolschPhoto, colW));
  const head = h('div', 'head', big(p.title.trim() || 'Title', { size:p.titleSize, space:p.titleSpace }));
  if (p.subtitle.trim()) head.append(h('p', 'sub', p.subtitle));
  if (p.author.trim()) head.append(h('p', 'by', 'by ' + p.author));
  if (isExtra(p) && p.side.trim()) head.append(h('div', 'side', ...p.side.trim().split(/\n+/).map(l => h('p', '', l.trim()))));
  const bare = !out.length && p.photos.length;      // photos only: the title goes on the first collage page
  const sheets = bare ? [] : pour(out, p.columns, label, head), col = p.photos;
  sheets.slice(0, -1).forEach(s => { s.querySelector('.next').textContent = 'Continues....'; });
  for (let i = 0; i < col.length; i += p.perPage) { const s = collage(col.slice(i, i + p.perPage), label, !i && (bare ? head : !isExtra(p) && p.author.trim() && h('div', 'head', big(p.author.trim())))); if (!isExtra(p)) s.classList.add('yellow'); sheets.push(s); }
  return sheets;
}
const titled = (text, f, width) => [{ make: () => { const w = Math.min(width, 110 * f.w / f.h), e = figure(f, w); e.style.width = w + 'mm'; return h('div', 'unit', h('h2', '', text), e); } }];   // heading and photo never part
function acquisSheets(parts){
  const whole = view === 'editor', colW = (182 - 12) / 3;
  const items = parts.flatMap(p => p.acquis.filter(a => a.title.trim() || a.text.trim()).flatMap(a => [
    { ref:a, make: () => h('h2', '', a.title.trim(), ...(p.author.trim() ? [h('span', 'from', 'by ' + p.author.trim())] : [])) },
    ...paragraphs(a.text).map(t => ({ ref:a, make: rest => h('p', '', rest ?? t) }))]));
  if (whole && issue.musicPhoto) items.push(...titled('United in Music', issue.musicPhoto, colW), { make: rest => h('p', '', rest ?? 'Keep adding to the Playlist!') });
  if (whole && issue.birthdays.trim()) items.push({ make: () => h('h2', '', 'Birthdays coming up') }, { make: rest => h('p', '', rest ?? issue.birthdays.trim()) });
  if (whole && issue.statPhoto) items.push(...titled('quarterly', issue.statPhoto, colW));
  return items.length ? pour(items, 3, COMMON, h('div', 'head', big(COMMON))) : [];
}
function issueSheets(){
  const e = issue.editorial, editorial = e.blocks.length || e.photos.length || issue.grolschPhoto ? partSheets(e) : [];
  const open = [cover(), ...(issue.pagePhoto ? [photoPage(issue.pagePhoto)] : [])], shared = acquisSheets(issue.parts), rows = []; let n = open.length + 2;
  const count = (title, author, sheets, kind = '') => { if (sheets.length) rows.push([oneLine(title), author.trim(), n, kind]); n += sheets.length; return sheets; };
  const rest = [...count(e.title || 'Editorial', e.author, editorial), ...issue.parts.flatMap(p => { const own = partSheets(p); own.forEach(s => { s.source = p; }); return count(p.title || 'Title', p.author, own, isExtra(p) ? p.section : ''); }), ...count(COMMON, '', shared)];
  editorial.forEach(s => { s.source = e; }); return [...open, contents(rows), ...rest, back()];
}
function render(){
  $('measure').replaceChildren();
  const sheets = view === 'contribute' ? [...partSheets(draft), ...acquisSheets([draft])] : issueSheets();
  sheets.forEach((s, i) => { const no = s.querySelector('.no'); if (no) no.textContent = String(i + 1); });
  const box = $('preview'), top = box.scrollTop;
  box.replaceChildren(...sheets.map(s => h('div', 'wrap', s)));
  fitPreview(); box.scrollTop = top; $('measure').replaceChildren();
}
function fitPreview(){ const w = $('preview').clientWidth - 44; document.documentElement.style.setProperty('--s', Math.min(1, w / (210 * 96 / 25.4))); }
let timer; const later = () => { clearTimeout(timer); timer = setTimeout(() => { render(); keep(); showSize(); }, view === 'editor' ? 500 : 250); };
const now = () => { clearTimeout(timer); render(); };
function showSize(){
  if (view === 'editor') return;
  const b = [...draft.photos, ...draft.blocks.filter(x => x.f).map(x => x.f)].reduce((a, f) => a + f.data.length, 0);
  $('size').textContent = b > MAIL_LIMIT ? `It is now about ${Math.round(b / 1e6)} MB, which may be too large for email. Remove some photos or split it into two files.` : b > 1e5 ? `It is now about ${(b / 1e6).toFixed(1)} MB.` : '';
}

// ---------------------------------------------------------------- forms
const FIELDS = { fSection:'section', fTitle:'title', fSubtitle:'subtitle', fAuthor:'author', fSide:'side', fColumns:'columns', fPerPage:'perPage' };
for (const [id, key] of Object.entries(FIELDS)) on(id, 'input', () => {
  const p = current(); if (!p) return;
  p[key] = key === 'columns' || key === 'perPage' ? +$(id).value : $(id).value;
  if (key === 'section') $('sideBox').hidden = !isExtra(p);
  if (view === 'editor') listParts(); if (key === 'columns') listStory(); later();
});
function button(text, label, fn, off){ const b = h('button', '', text); b.type = 'button'; b.disabled = !!off; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; }
const move = (a, i, d) => { const [x] = a.splice(i, 1); a.splice(i + d, 0, x); };
// ---- the story: paragraphs, subtitles and photos, with a gap before, between and after them
let undo = [], drag = null, openGap = -1;             // drag: the photo being dragged
function change(fn){                                   // every step that can be undone goes through here
  const p = current(); if (!p) return;
  undo.push({ p, blocks: p.blocks.map(b => ({ ...b })), photos:[...p.photos] }); if (undo.length > 40) undo.shift();
  openGap = -1; const focus = fn(p); listStory(); listPhotos(); later();
  if (focus){ const a = $('story').querySelectorAll('.block')[focus[0]]?.querySelector('textarea'); if (a){ a.focus(); a.setSelectionRange(focus[1], focus[1]); } }
}
on('undo', 'click', () => { const u = undo.pop(); if (!u || u.p !== current()) return; u.p.blocks = u.blocks; u.p.photos = u.photos; listStory(); listPhotos(); later(); });
function placePhoto(f, at){
  change(p => {
    const from = p.blocks.findIndex(b => b.f === f), old = from >= 0 ? p.blocks.splice(from, 1)[0] : { t:'img', f, size:1 };
    p.photos = p.photos.filter(x => x !== f); p.blocks.splice(from >= 0 && from < at ? at - 1 : at, 0, old);
  });
}
const toCollage = f => change(p => { p.blocks = p.blocks.filter(b => b.f !== f); if (!p.photos.includes(f)) p.photos.push(f); });
async function readAll(files){
  const good = [], bad = []; say('Reading photos…');
  for (const f of files) try { good.push(await readPhoto(f)); } catch { bad.push(f.name); }
  say(bad.length ? `This browser cannot read: ${bad.join(', ')}. Save them as JPEG and try again.` : '', true);
  return good;
}
async function addFiles(files, at){                    // at: place in the story, or undefined for the collage
  const p = current(); if (!p || !files.length) return;
  const good = await readAll(files); if (p !== current() || !good.length) return;
  change(q => { if (at === undefined) q.photos.push(...good); else q.blocks.splice(at, 0, ...good.map(f => ({ t:'img', f, size:1 }))); });
}
function dragFrom(el, f){
  el.draggable = true;
  el.addEventListener('dragstart', e => { drag = f; e.dataTransfer.setData('text/plain', 'photo'); e.dataTransfer.effectAllowed = 'move'; document.body.classList.add('dragging'); });
  el.addEventListener('dragend', () => { drag = null; document.body.classList.remove('dragging'); mark(null); });
}
const carries = e => drag || [...e.dataTransfer.types].includes('Files');
function dropOn(el, fn){
  el.addEventListener('dragover', e => { if (!carries(e)) return; e.preventDefault(); e.stopPropagation(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => { if (!carries(e)) return; e.preventDefault(); e.stopPropagation(); el.classList.remove('over'); fn(drag, [...e.dataTransfer.files]); });
}
function gap(i){
  const p = current(), g = h('div', 'gap'), plus = button('+', `Insert at position ${i + 1}`, () => { openGap = openGap === i ? -1 : i; listStory(); });
  plus.setAttribute('aria-expanded', openGap === i); g.append(plus);
  dropOn(g, (f, files) => f ? placePhoto(f, i) : addFiles(files, i));
  if (openGap === i){
    const add = t => change(q => { q.blocks.splice(i, 0, { t, text:'' }); return [i, 0]; }), input = h('input'); input.type = 'file'; input.accept = 'image/*'; input.multiple = true;
    picker(input, null, files => addFiles(files, i));
    const menu = h('div', 'menu', button('Subtitle', '', () => add('h')), button('Text', '', () => add('p')), h('label', 'btn', 'New photo', input));
    p.photos.forEach((f, n) => { const b = button('', `Insert photo ${n + 1}${f.caption ? ', ' + f.caption : ''}`, () => placePhoto(f, i)), img = h('img'); img.src = f.url; img.alt = ''; b.className = 'thumb'; b.append(img); menu.append(b); });
    g.append(menu);
  }
  return g;
}
// dropping on a block works too: upper half puts the photo before it, lower half after it
function blockTarget(el, i){
  const after = e => { const b = el.getBoundingClientRect(); return e.clientY > b.top + b.height / 2; }, clear = () => el.classList.remove('before', 'after');
  el.addEventListener('dragover', e => { if (!carries(e)) return; e.preventDefault(); const a = after(e); el.classList.toggle('after', a); el.classList.toggle('before', !a); });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) clear(); });
  el.addEventListener('drop', e => { if (!carries(e)) return; e.preventDefault(); e.stopPropagation(); clear(); const at = i + (after(e) ? 1 : 0), files = [...e.dataTransfer.files]; if (drag) placePhoto(drag, at); else addFiles(files, at); });
  return el;
}
function grow(a){ a.style.height = 'auto'; a.style.height = a.scrollHeight + 2 + 'px'; }
function textBlock(b, i){
  const a = h('textarea'); a.value = b.text; a.rows = 1; a.setAttribute('aria-label', b.t === 'h' ? 'Subtitle' : 'Paragraph'); a.placeholder = b.t === 'h' ? 'Subtitle' : 'Text';
  a.addEventListener('input', () => { b.text = a.value; grow(a); later(); });
  a.addEventListener('keydown', e => {
    const p = current(), prev = p.blocks[i - 1];
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); const l = a.value.slice(0, a.selectionStart), x = a.value.slice(a.selectionEnd); change(q => { b.text = l; q.blocks.splice(i + 1, 0, { t:'p', text:x }); return [i + 1, 0]; }); }
    else if (e.key === 'Backspace' && !a.selectionStart && !a.selectionEnd && prev && prev.t !== 'img'){ e.preventDefault(); change(q => { const n = q.blocks[i - 1].text.length; q.blocks[i - 1].text += b.text; q.blocks.splice(i, 1); return [i - 1, n]; }); }
  });
  a.addEventListener('paste', e => {
    const list = paragraphs(e.clipboardData.getData('text/plain')); if (list.length < 2) return;
    e.preventDefault(); const l = a.value.slice(0, a.selectionStart), x = a.value.slice(a.selectionEnd);
    change(q => { b.text = l + list[0]; const last = list.length - 1; q.blocks.splice(i + 1, 0, ...list.slice(1).map((t, n) => ({ t:'p', text: n === last - 1 ? t + x : t }))); return [i + last, list[last].length]; });
  });
  return h('div', 'block ' + (b.t === 'h' ? 'sub' : ''), a, h('div', 'tools', button(b.t === 'h' ? 'Make paragraph' : 'Make subtitle', '', () => change(() => { b.t = b.t === 'h' ? 'p' : 'h'; })), button('Remove', '', () => change(q => { q.blocks.splice(i, 1); }))));
}
function captionField(f){ const c = h('input'); c.value = f.caption; c.maxLength = 1000; c.placeholder = 'Caption'; c.setAttribute('aria-label', 'Caption'); c.addEventListener('input', () => { f.caption = c.value; later(); }); return c; }
function thumb(f){ const img = h('img'); img.src = f.url; img.alt = ''; img.title = 'Drag me'; dragFrom(img, f); return img; }
function photoBlock(b, i){
  const p = current(), size = h('select'); size.setAttribute('aria-label', 'Photo width');
  ['One column', ...(p.columns > 2 ? ['Two columns'] : []), ...(p.columns > 1 ? ['Full width'] : [])].forEach((t, n, all) => size.append(new Option(t, n === all.length - 1 && n ? 3 : n + 1)));
  size.value = p.columns === 1 ? 1 : b.size >= p.columns ? 3 : b.size; size.addEventListener('change', () => change(() => { b.size = +size.value; }));
  return h('div', 'block pic', thumb(b.f), h('div', '', captionField(b.f), size, h('div', 'tools',
    button('↑', 'Move photo up', () => placePhoto(b.f, i - 1), !i), button('↓', 'Move photo down', () => placePhoto(b.f, i + 2), i === p.blocks.length - 1),
    button('To collage', '', () => toCollage(b.f)), button('Remove', 'Remove photo', () => change(q => { q.blocks.splice(i, 1); })))));
}
function listStory(){
  const p = current(); if (!p) return;
  $('pasteBox').hidden = p.blocks.length > 0; $('storyTools').hidden = !p.blocks.length && !undo.length; $('undo').disabled = !undo.length || undo.at(-1).p !== p;
  $('story').replaceChildren(...(p.blocks.length ? p.blocks.flatMap((b, i) => [gap(i), blockTarget(b.t === 'img' ? photoBlock(b, i) : textBlock(b, i), i)]).concat(gap(p.blocks.length)) : []));
  $('story').querySelectorAll('textarea').forEach(grow);
}
const placeText = text => { const list = paragraphs(text); if (list.length){ $('fPaste').value = ''; change(p => { p.blocks.push(...list.map(t => ({ t:'p', text:t }))); }); } };
on('fPaste', 'paste', e => { const t = e.clipboardData.getData('text/plain'); if (t.trim()){ e.preventDefault(); placeText($('fPaste').value + t); } });
on('usePaste', 'click', () => placeText($('fPaste').value));
on('clearText', 'click', () => { if (confirm('Remove the whole text? Photos in it move to the collage.')) change(p => { p.photos.push(...p.blocks.filter(b => b.f).map(b => b.f)); p.blocks = []; }); });

function listPhotos(){
  const p = current(); if (!p) return;
  const redo = fn => () => change(fn);
  $('photos').replaceChildren(...p.photos.map((f, i) => h('li', '', thumb(f), h('div', '', captionField(f), h('div', 'tools',
    button('↑', `Move photo ${i + 1} up`, redo(q => { move(q.photos, i, -1); }), !i), button('↓', `Move photo ${i + 1} down`, redo(q => { move(q.photos, i, 1); }), i === p.photos.length - 1),
    button('Remove', `Remove photo ${i + 1}`, redo(q => { q.photos.splice(i, 1); })))))));
}
dropOn($('tray'), (f, files) => f ? toCollage(f) : addFiles(files));

// ---- dropping straight onto the page preview
let target = null;
function mark(t){ target?.el.classList.remove('before', 'after'); target = t; t?.el.classList.add(t.after ? 'after' : 'before'); }
function spot(e){
  const p = current(); if (!p) return null;
  let el = e.target.closest('.sheet') && e.target; while (el && !el.ref) el = el.parentElement;
  if (!el){                                            // beside the text: take the nearest piece in that column
    const col = e.target.closest?.('.col'); el = col && [...col.children].filter(x => x.getBoundingClientRect().top < e.clientY).at(-1);
  }
  if (!el || !p.blocks.includes(el.ref)) return null;
  const b = el.getBoundingClientRect(); return { el, ref:el.ref, after: e.clientY > b.top + b.height / 2 };
}
$('preview').addEventListener('dragover', e => { if (!carries(e)) return; e.preventDefault(); const t = spot(e); if (t?.el !== target?.el || t?.after !== target?.after) mark(t); });
$('preview').addEventListener('dragleave', e => { if (!$('preview').contains(e.relatedTarget)) mark(null); });
$('preview').addEventListener('drop', e => {
  if (!carries(e)) return; e.preventDefault(); e.stopPropagation();
  const p = current(), t = spot(e), files = [...e.dataTransfer.files], f = drag; mark(null); if (!p) return;
  if (!t && view === 'editor') return say('Press "Edit" on the contribution first, then drop the photo into its text.', true);
  const at = t ? p.blocks.indexOf(t.ref) + (t.after ? 1 : 0) : p.blocks.length;
  if (f) placePhoto(f, at); else addFiles(files, at);
});

// ---- something to share with everyone
function listAcquis(){
  const p = current(); if (!p || !$('acquis')) return;
  $('acquisBox').hidden = p === issue.editorial;
  if (!p.acquis.length) p.acquis.push({ title:'', text:'' });
  $('acquis').replaceChildren(...p.acquis.map((a, i) => {
    const t = h('input'), x = h('textarea'); t.value = a.title; t.maxLength = 300; x.value = a.text; x.rows = 3;
    t.addEventListener('input', () => { a.title = t.value; later(); }); x.addEventListener('input', () => { a.text = x.value; later(); });
    return h('li', '', h('label', '', 'What is it?', t), h('label', '', 'Why share it? ', h('span', 'opt', 'one line is enough'), x), ...(p.acquis.length > 1 ? [button('Remove', `Remove item ${i + 1}`, () => { p.acquis.splice(i, 1); listAcquis(); later(); })] : []));
  }));
}
on('moreAcquis', 'click', () => { current()?.acquis.push({ title:'', text:'' }); listAcquis(); });
function fill(){ const p = current(); $('form').hidden = !p; if (!p) return; for (const [id, key] of Object.entries(FIELDS)) if ($(id)) $(id).value = p[key]; openGap = -1; listStory(); listPhotos(); listAcquis(); showTitleSet(); if ($('sideBox')) $('sideBox').hidden = !isExtra(p); }
function listParts(){
  const row = (p, name, tools) => { const li = h('li', p === editing ? 'on' : '', h('strong', '', oneLine(p.title) || 'Untitled'), h('span', 'opt', name), h('div', 'tools', button('Edit', `Edit ${p.title}`, () => edit(p)), ...tools)); return li; };
  const redo = () => { listParts(); later(); };
  $('parts').replaceChildren(row(issue.editorial, issue.editorial.author || 'by the editors', []), ...issue.parts.map((p, i) => row(p, p.author, [
    button('↑', `Move ${p.title} up`, () => { move(issue.parts, i, -1); redo(); }, !i), button('↓', `Move ${p.title} down`, () => { move(issue.parts, i, 1); redo(); }, i === issue.parts.length - 1),
    button('Remove', `Remove ${p.title}`, () => { if (!confirm(`Remove "${p.title || 'Untitled'}" from this issue?`)) return; issue.parts.splice(i, 1); if (editing === p) edit(null); redo(); })])));
}
function edit(p){ editing = p; $('formTitle').textContent = p === issue.editorial ? 'Edit the editorial' : 'Edit this contribution'; fill(); listParts(); if (!p) return; $('form').scrollIntoView({ block:'start' });
  const box = $('preview'), at = [...box.querySelectorAll('.sheet')].find(s => s.source === p); if (at) box.scrollTop += at.getBoundingClientRect().top - box.getBoundingClientRect().top - 16; }
function show(){
  clearTimeout(timer); editing = null; say('');
  if (view === 'editor'){ $('issueNo').value = issue.no; $('issueDate').value = issue.date; $('issueImprint').value = issue.imprint; $('issueBirthdays').value = issue.birthdays; listSpecials(); listParts(); }
  fill(); render(); showSize();
}
function setTitle(key, step, low, high){ const p = current(); if (!p) return; p[key] = Math.min(high, Math.max(low, p[key] + step)); showTitleSet(); later(); }
function showTitleSet(){ const p = current(); if (!p || !$('titleSet')) return; $('sizeNow').textContent = p.titleSize + ' %'; $('spaceNow').textContent = (p.titleSpace > 0 ? '+' : '') + p.titleSpace; }
on('sizeDown', 'click', () => setTitle('titleSize', -5, 40, 200)); on('sizeUp', 'click', () => setTitle('titleSize', 5, 40, 200));
on('spaceDown', 'click', () => setTitle('titleSpace', -1, -10, 20)); on('spaceUp', 'click', () => setTitle('titleSpace', 1, -10, 20));
on('titleAuto', 'click', () => { const p = current(); if (!p) return; p.titleSize = 100; p.titleSpace = 0; p.title = oneLine(p.title); $('fTitle').value = p.title; showTitleSet(); later(); });
on('formDone', 'click', () => edit(null));
on('issueNo', 'input', () => { issue.no = $('issueNo').value; later(); });
on('issueDate', 'input', () => { issue.date = $('issueDate').value; later(); });

on('issueBirthdays', 'input', () => { issue.birthdays = $('issueBirthdays').value; later(); });
on('issueImprint', 'input', () => { issue.imprint = $('issueImprint').value; later(); });
function listSpecials(){
  $('specials').replaceChildren(...Object.entries(SPECIALS).map(([key, name]) => {
    const f = issue[key], input = h('input'); input.type = 'file'; input.accept = 'image/*';
    picker(input, null, async ([file]) => { try { issue[key] = { ...await readPhoto(file, PRINT_SIDE), caption: f ? f.caption : '' }; say(''); } catch { say('This browser cannot read that photo. Save it as JPEG and try again.', true); } listSpecials(); later(); });
    const box = h('div', '', h('label', 'btn', name + (f ? ': replace photo' : ': choose photo'), input));
    if (!f) return h('div', 'special', box);
    const img = h('img'); img.src = f.url; img.alt = '';
    const cap = h('input'); cap.value = f.caption; cap.maxLength = 1000; cap.addEventListener('input', () => { f.caption = cap.value; later(); });
    box.append(h('label', '', 'Caption for ' + name, cap), button('Remove', 'Remove photo: ' + name, () => { issue[key] = null; listSpecials(); later(); }));
    return h('div', 'special', img, box);
  }));
}

// ---------------------------------------------------------------- files
function picker(input, drop, fn){
  if (!input) return;
  input.addEventListener('change', async () => { const files = [...input.files]; input.value = ''; if (files.length) await fn(files); });
  if (!drop) return;
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); fn([...e.dataTransfer.files]); });
}
for (const t of ['dragover', 'drop']) addEventListener(t, e => e.preventDefault());   // a missed drop must not leave the page
function download(obj, name){
  const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type:'application/json' })); a.download = name; a.hidden = true; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const safeName = s => s.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50);
const readJson = async (file, kind) => { const o = JSON.parse(await file.text()); if (!o || o.format !== kind) throw new Error('wrong kind of file'); return o; };
const hasContent = p => !!(p.title || p.blocks.length || p.photos.length || p.acquis.some(a => a.title || a.text));

picker($('fPhotos'), null, files => addFiles(files));
function complete(){
  const only = !draft.blocks.length && !draft.photos.length && draft.acquis.some(a => a.title.trim() || a.text.trim());
  const missing = [!draft.title.trim() && !only && 'fTitle', !draft.author.trim() && 'fAuthor'].filter(Boolean);
  for (const id of ['fTitle', 'fAuthor']) $(id).classList.toggle('missing', missing.includes(id));
  if (!missing.length) return true;
  say(`Please fill in the ${missing.map(id => id === 'fTitle' ? 'title' : 'author').join(' and the ')} first.`, true);
  $(missing[0]).focus(); return false;
}
const draftName = () => `EGN_${safeName(draft.author)}_${safeName(draft.title) || 'Common-Market'}`;
const packDraft = () => ({ format:'egn-contribution', version:2, ...packPart(draft) });
// Phones can hand a file to the mail app. Elsewhere a website cannot attach files: save it, then offer ways to write the email.
let fileUrl = null;
function link(text, href, cls){ const a = h('a', cls || 'btn', text); a.href = href; return a; }
function handOver(){                            // real links stay on the page, in case the browser blocks the automatic download
  const name = draftName() + '.json', subject = `European Governews: ${draft.title || COMMON} (${draft.author})`, text = `Attached: ${name}`, q = encodeURIComponent;
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(new Blob([JSON.stringify(packDraft())], { type:'application/json' }));
  const file = link('Save the file again', fileUrl); file.download = name;
  const gmail = link('Write in Gmail', `https://mail.google.com/mail/?view=cm&fs=1&to=${q(ADDRESS)}&su=${q(subject)}&body=${q(text)}`); gmail.target = '_blank'; gmail.rel = 'noopener noreferrer';
  const copy = button('Copy address', '', async () => { try { await navigator.clipboard.writeText(ADDRESS); copy.textContent = 'Copied'; } catch { getSelection().selectAllChildren($('mailTo')); } }), to = h('strong', '', ADDRESS); to.id = 'mailTo';
  $('handover').replaceChildren(h('ol', '',
    h('li', '', h('p', '', 'The file ', h('strong', '', name), ' is in your downloads.'), h('div', 'tools', file)),
    h('li', '', h('p', '', 'Write an email to ', to, ' and attach the file.'), h('div', 'tools', link('Write in my mail program', `mailto:${ADDRESS}?subject=${q(subject)}&body=${q(text)}`), gmail, copy))));
  $('handover').hidden = false; file.click();
  say(''); $('handover').scrollIntoView({ block:'nearest' });
}
const guarded = fn => async () => { try { await fn(); } catch (e){ say(`That did not work: ${e.message}`, true); } };
on('send', 'click', guarded(async () => {
  if (!complete()) return;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare){
    const data = JSON.stringify(packDraft());
    const file = [['.json', 'application/json'], ['.txt', 'text/plain']].map(([end, type]) => new File([data], draftName() + end, { type })).find(f => navigator.canShare({ files:[f] }));
    if (file) try {
      await navigator.share({ files:[file], title:`European Governews: ${draft.title} (${draft.author})`, text:`For ${ADDRESS}` });
      return say(`If you chose your mail app, check that it goes to ${ADDRESS}.`);
    } catch (e){
      if (e.name === 'AbortError') return say('Not sent.');
    }
  }
  handOver();
}));
on('save', 'click', guarded(() => { if (complete()) handOver(); }));
picker($('open'), null, async ([f]) => {
  if (hasContent(draft) && !confirm('Replace your current draft with this file?')) return;
  try { draft = await unpackPart(await readJson(f, 'egn-contribution')); fill(); later(); say('Opened.'); } catch { say('That is not a readable contribution file.', true); }
});
on('clear', 'click', async () => { if (!confirm('Delete your draft from this browser?')) return; clearTimeout(timer); draft = newPart(); await store('readwrite', s => s.delete('draft')); fill(); now(); showSize(); say('Draft deleted.'); });
picker($('importFiles'), $('dropFiles'), async files => {
  const bad = []; let n = 0; say('Reading files…');
  for (const f of files) try { issue.parts.push(await unpackPart(await readJson(f, 'egn-contribution'))); n++; } catch { bad.push(f.name); }
  listParts(); later(); say(`${n} added.` + (bad.length ? ` Not readable: ${bad.join(', ')}` : ''), bad.length);
});
on('issueSave', 'click', guarded(async () => {
  const parts = []; for (const p of issue.parts) parts.push(packPart(p));
  download({ format:'egn-issue', version:2, no:issue.no, date:issue.date, imprint:issue.imprint, birthdays:issue.birthdays, ...eachSpecial(issue, packPhoto), editorial: packPart(issue.editorial), parts }, `EGN-issue_${safeName(issue.no) || 'draft'}.json`);
}));
picker($('issueOpen'), null, async ([f]) => {
  if ((issue.parts.length || hasContent({ ...issue.editorial, title:'' })) && !confirm('Replace the current issue with this file?')) return;
  try {
    const o = await readJson(f, 'egn-issue'), parts = [], special = {}; for (const k of Object.keys(SPECIALS)) special[k] = o[k] ? await unpackPhoto(o[k]) : null; for (const p of Array.isArray(o.parts) ? o.parts : []) parts.push(await unpackPart(p));
    issue = { no:str(o.no, 40), date:str(o.date, 80), imprint:str(o.imprint, 2000), birthdays:str(o.birthdays, 2000), ...special, editorial: await unpackPart(o.editorial), parts }; show(); later(); say('Opened.');
  } catch { say('That is not a readable working file.', true); }
});
on('issueClear', 'click', async () => { if (!confirm('Delete this issue from this browser? Contribution files you saved are not affected.')) return; clearTimeout(timer); issue = newIssue(); await store('readwrite', s => s.delete('issue')); show(); });
on('issuePdf', 'click', async () => {
  now(); await Promise.all([...$('preview').querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  const t = document.title; document.title = 'European-Governews_' + (safeName(issue.no) || 'draft'); print(); document.title = t;
});

// invented example, pictures drawn on the spot
on('example', 'click', () => {
  if (hasContent(draft) && !confirm('Replace your current draft with the example?')) return;
  const pic = (w, hh, a, b) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, w, hh); g.fillStyle = b; g.beginPath(); g.moveTo(0, hh); g.lineTo(w * .35, hh * .35); g.lineTo(w * .6, hh * .7); g.lineTo(w * .8, hh * .5); g.lineTo(w, hh); g.fill(); g.fillStyle = '#ffcc00'; g.beginPath(); g.arc(w * .75, hh * .22, Math.min(w, hh) * .09, 0, 7); g.fill(); return photo(toJpeg(c, .85), w, hh); };
  const s = 'This is an invented example. It shows how your text flows through the columns and on to the next page when there is more of it. ', f = [pic(1200, 800, '#9fc2ff', '#1f4fb8'), pic(800, 1100, '#cfe3ff', '#3a5c26'), pic(1200, 800, '#f2d47e', '#9c4829'), pic(1000, 1000, '#78d1c6', '#1a5a94'), pic(1400, 800, '#e2f4ec', '#4e7830'), pic(1200, 900, '#f4c7a9', '#665d55')];
  ['The view from the train', 'First hill', 'Evening', 'The harbour, before the boats came back', 'Second hill', 'Last day'].forEach((t, i) => { f[i].caption = t; });
  const t = n => ({ t:'p', text:s.repeat(n).trim() });
  undo = []; draft = { ...newPart(), title:'A week by the sea', subtitle:'Notes from an invented holiday', author:'Example Person',
    blocks:[t(3), { t:'img', f:f[0], size:1 }, t(4), { t:'h', text:'The second day' }, t(5), { t:'img', f:f[4], size:2 }, t(3), { t:'h', text:'The way back' }, t(4)], photos:[f[1], f[2], f[3], f[5]],
    acquis:[{ title:'A song for long train journeys', text:'Invented, but you would like it.' }] };
fill(); later();
});

// ---------------------------------------------------------------- start
addEventListener('resize', fitPreview);
document.fonts.addEventListener('loadingdone', () => later());       // page breaks depend on the real fonts
(async () => {
  await Promise.all(['400 1em "EGN Serif"', '700 1em "EGN Serif"', '900 1em "EGN Big"', '400 1em "EGN Sans"', '700 1em "EGN Sans"'].map(f => document.fonts.load(f, 'AaĀāΩЖ').catch(() => {})));
  const d = await store('readonly', s => s.get('draft')), i = await store('readonly', s => s.get('issue'));
  if (d) try { draft = wake(await freshen(d)); } catch { say('Your last draft could not be read.', true); }
  if (i) try { await freshen({ photos: Object.keys(SPECIALS).map(k => i[k]) }); for (const p of [i.editorial, ...i.parts]) await freshen(p); issue = { ...newIssue(), ...i, ...eachSpecial(i, withUrl), editorial: wake(i.editorial), parts: i.parts.map(wake) }; } catch { say('The last issue could not be read. Open your working file instead.', true); }
  show();
})();
