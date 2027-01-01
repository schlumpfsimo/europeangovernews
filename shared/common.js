'use strict';
// Shared by submit/ (the form for contributors) and editors/ (not linked from anywhere).
// Everything here runs in the browser. Nothing is sent: see the Content-Security-Policy in both pages.
const $ = id => document.getElementById(id);
const on = (id, type, fn) => $(id)?.addEventListener(type, fn);   
const MAX_SIDE = 2400, PRINT_SIDE = 3508, QUALITY = .82, MAIL_LIMIT = 18e6;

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
const newPart = () => ({ section:SECTIONS[0], title:'', subtitle:'', author:'', titleSize:100, titleSpace:0, side:'', blocks:[], columns:2, perPage:4, photos:[], acquis:[] });
const SPECIALS = { coverPhoto:'Cover photo', pagePhoto:'Full-page photo', grolschPhoto:'Grolsch of the month', musicPhoto:'United in Music', statPhoto:'quarterly', backPhoto:'ADVERTISMENT' };
const eachSpecial = (o, fn) => Object.fromEntries(Object.keys(SPECIALS).map(k => [k, o[k] ? fn(o[k]) : null]));
const newIssue = () => ({ no:'', date:'', imprint:'', birthdays:'', spare:[], ...eachSpecial({}), editorial:{ ...newPart(), title:'Editorial' }, parts:[] });

const toBase64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const packPhoto = f => f && { caption:f.caption, who:f.who, data:f.data };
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
  const p = { ...newPart(), section:SECTIONS.includes(o.section) ? o.section : SECTIONS[0], title:str(o.title, 300), subtitle:str(o.subtitle, 500), author:str(o.author, 200), titleSize:int(o.titleSize, 40, 200, 100), titleSpace:int(o.titleSpace, -10, 20, 0), side:str(o.side, 5000), columns:int(o.columns, 1, 3, 2), perPage:int(o.perPage, 1, 9, 4) };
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
    bmp.close(); if (f.who) out.who = str(f.who, 200);      // whose photo it is, once it is used elsewhere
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
const wake = p => p.blocks ? { ...newPart(), ...p, photos: p.photos.map(withUrl), blocks: p.blocks.map(b => b.t === 'img' ? { ...b, f: withUrl(b.f) } : b) }
  : fromOld({ ...newPart(), ...p, photos: p.photos.map(withUrl) });

// a line that starts with * is a subtitle; several such lines in a row are a list and stay text
function textBlocks(text){
  const lines = text.replace(/\r\n?/g, '\n').split('\n'), star = l => /^\s*\*/.test(l || ''), gaps = /\n[ \t]*\n/.test(lines.join('\n').trim()), out = []; let rest = [];
  const flush = () => { out.push(...paragraphs(rest.join('\n'), gaps).map(t => ({ t:'p', text:t }))); rest = []; };
  lines.forEach((l, i) => { const m = l.match(/^\s*\*\s*([^*]{1,120}?)\s*\*?\s*$/); if (m && m[1] && !star(lines[i - 1]) && !star(lines[i + 1])){ flush(); out.push({ t:'h', text:m[1] }); } else rest.push(l); });
  flush(); return out;
}
// pasted text: paragraphs are divided by empty lines, or else every line is one
function paragraphs(text, gapped){
  const t = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim(); if (!t) return [];
  const gaps = gapped ?? /\n[ \t]*\n/.test(t);
  return t.split(gaps ? /\n(?:[ \t]*\n)+/ : /\n/).map(x => {
    const lines = x.split('\n').map(l => l.trim());
    const wrapped = lines.length > 1 && lines.slice(0, -1).every(l => l.length >= 55 && l.length <= 80);   // broken by a mail program
    return lines.join(wrapped ? ' ' : '\n').trim();
  }).filter(Boolean);
}

const ADDRESS = ['everythingnothingistitute', 'gmail.com'].join('@');
function button(text, label, fn, off){ const b = h('button', '', text); b.type = 'button'; b.disabled = !!off; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; }
const move = (a, i, d) => { const [x] = a.splice(i, 1); a.splice(i + d, 0, x); };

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
const guarded = fn => async () => { try { await fn(); } catch (e){ say(`That did not work: ${e.message}`, true); } };
// a contribution file holds several parts: the report, full pages, and the one-liners with the first of them
async function unpackFile(o){
  const list = Array.isArray(o.parts) ? o.parts.slice(0, 50) : [o], parts = [];
  for (const p of list) parts.push(await unpackPart({ ...p, author: p && p.author || o.author }));
  return parts;
}
