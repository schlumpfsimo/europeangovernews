'use strict';
// Everything here runs in the browser. Nothing is sent: see the Content-Security-Policy in index.html.
const $ = id => document.getElementById(id);
const MAX_SIDE = 1800, QUALITY = .82, MAIL_LIMIT = 18e6;

function h(tag, cls, ...kids){ const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; }
function say(text, bad){ $('status').textContent = text; $('status').classList.toggle('bad', !!bad); }

// ---------------------------------------------------------------- data
// photo: { blob, url, w, h, caption, place: 'collage' | 'text', after }
const SECTIONS = ['State of the Union', 'Acquis Communautaire'];
const newPart = () => ({ section:SECTIONS[0], title:'', subtitle:'', author:'', text:'', columns:3, perPage:4, photos:[] });
const newIssue = () => ({ no:'', date:'', imprint:'', coverPhoto:null, backPhoto:null, editorial:{ ...newPart(), title:'Editorial' }, parts:[] });
let draft = newPart(), issue = newIssue();
let view = 'contribute', editing = null;              // editing: the part open in the editor view
const current = () => view === 'contribute' ? draft : editing;

const toBase64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const packPhoto = async f => f && { caption:f.caption, place:f.place, after:f.after, data: await toBase64(f.blob) };
async function packPart(p){
  const photos = [];
  for (const f of p.photos) photos.push(await packPhoto(f));
  return { section:p.section, title:p.title, subtitle:p.subtitle, author:p.author, text:p.text, columns:p.columns, perPage:p.perPage, photos };
}
// files come from other people: accept only what we know, as plain text and JPEG data
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
const int = (v, a, b, d) => Number.isInteger(v) && v >= a && v <= b ? v : d;
async function unpackPart(o){
  if (!o || typeof o !== 'object') throw new Error('not a contribution');
  const p = { section:SECTIONS.includes(o.section) ? o.section : SECTIONS[0], title:str(o.title, 300), subtitle:str(o.subtitle, 500), author:str(o.author, 200), text:str(o.text, 2e6), columns:int(o.columns, 1, 3, 3), perPage:int(o.perPage, 1, 9, 4), photos:[] };
  for (const f of Array.isArray(o.photos) ? o.photos : []) p.photos.push(await unpackPhoto(f));
  return p;
}
async function unpackPhoto(f){
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(f && f.data);
    if (!m) throw new Error('unreadable photo');
    const blob = fromBase64(m[1]);
    const bmp = await createImageBitmap(blob);        // also proves that it really is a picture
    const out = photo(blob, bmp.width, bmp.height, str(f.caption, 1000), f.place === 'text' ? 'text' : 'collage', int(f.after, 0, 99999, 0));
    bmp.close();
    return out;
}
function photo(blob, w, h, caption = '', place = 'collage', after = 0){ return { blob, url: URL.createObjectURL(blob), w, h, caption, place, after }; }

const fromBase64 = b64 => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type:'image/jpeg' });
// not toBlob: the browser may drop a canvas, and with it the photo, before toBlob answers
function toJpeg(canvas, quality){
  const d = canvas.toDataURL('image/jpeg', quality); if (!d.startsWith('data:image/jpeg;base64,')) throw new Error('unreadable');
  return fromBase64(d.slice(23));
}

// redrawing a photo keeps only its pixels: place, time and camera details are gone
async function readPhoto(file){
  const bmp = await createImageBitmap(file, { imageOrientation:'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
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
const withUrl = f => f ? { ...f, url: URL.createObjectURL(f.blob) } : null;
const bare = p => ({ ...p, photos: p.photos.map(noUrl) });
const keep = () => view === 'contribute'
  ? store('readwrite', s => s.put(bare(draft), 'draft'))
  : store('readwrite', s => s.put({ ...issue, coverPhoto: noUrl(issue.coverPhoto), backPhoto: noUrl(issue.backPhoto), editorial: bare(issue.editorial), parts: issue.parts.map(bare) }, 'issue'));
const wake = p => ({ ...newPart(), ...p, photos: p.photos.map(withUrl) });

// ---------------------------------------------------------------- paper
const paras = text => text.replace(/\r/g, '').split(/\n[ \t]*\n+/).flatMap(b => {
  const out = []; let run = [];
  for (const line of b.split('\n')) if (/^#+\s+\S/.test(line)){ if (run.length) out.push(run.join('\n')); run = []; out.push(line); } else run.push(line);
  if (run.length) out.push(run.join('\n'));
  return out;
}).map(t => t.trim()).filter(Boolean);

const NS = 'http://www.w3.org/2000/svg';
function svg(cls, box, shapes){
  const e = document.createElementNS(NS, 'svg'); e.setAttribute('viewBox', box); e.setAttribute('class', cls); e.setAttribute('aria-hidden', 'true');
  for (const [points, x, y] of shapes){ const p = document.createElementNS(NS, 'polygon'); p.setAttribute('points', points); p.setAttribute('transform', `translate(${x} ${y})`); p.setAttribute('fill', '#ffcc00'); e.append(p); }
  return e;
}
const circle = () => svg('stars', '-100 -100 200 200', Array.from({ length:12 }, (_, i) => ['0,-16 4.6,-4.9 16,-4.9 6.6,1.7 10.1,14.1 0,7.4 -10.1,14.1 -6.6,1.7 -16,-4.9 -4.6,-4.9', 78 * Math.sin(i * Math.PI / 6), -78 * Math.cos(i * Math.PI / 6)]));
const inIssue = t => view === 'editor' ? t : '';
const meta = () => h('div', 'meta', h('span', '', 'Issue ' + inIssue(issue.no)), svg('', '-10 -10 20 20', [['0,-10 3,-3 10,0 3,3 0,10 -3,3 -10,0 -3,-3', 0, 0]]), h('span', '', inIssue(issue.date)));
const foot = () => h('div', 'foot', h('span', '', 'European Governews'), h('span', 'no'));
function preamble(){
  return h('div', 'pre', ...[['RESOLVED', ' to uphold the bonds of friendship that overcome all frontiers,'], ['DETERMINED', ' to preserve the ties forged through tears, laughter, and Grolsch,'], ['IN VIEW', ' of further steps to be taken in order to advance Friendship integration,'], ['HAVE DECIDED', ' to establish European Governews and to this end are publishing a common paper.']].map(([a, b]) => h('p', '', h('strong', '', a), b)));
}
// label = name of the section in the blue band
function sheet(label){
  const body = h('div', 'body'), s = h('div', 'sheet', meta(), h('div', 'band', label), h('div', 'motto', 'in distantia concordia'), body, foot());
  $('measure').append(s);
  return { s, body };
}
function lead(f){
  const img = h('img'); if (f){ img.src = f.url; img.alt = f.caption; } else { img.src = '../europe-map.png'; img.alt = 'Map of Europe'; img.className = 'pixel'; }
  const fig = h('figure', 'lead', img); if (f && f.caption) fig.append(h('figcaption', '', f.caption)); return fig;
}
function cover(){
  const body = h('div', 'body', h('h1', 'mast', 'European Governews'), meta(), lead(issue.coverPhoto));
  const s = h('div', 'sheet cover', preamble(), h('div', 'band', 'in distantia concordia'), circle(), body, foot());
  $('measure').append(s); return { s, body };
}
function back(){
  const s = h('div', 'sheet back', preamble(), h('div', 'band', 'in distantia concordia'), circle(),
    h('div', 'body', ...(issue.backPhoto ? [h('p', 'ad', 'ADVERTISEMENT'), lead(issue.backPhoto)] : []),
      h('p', 'imprint', h('strong', '', 'European Governews'), ' is produced and distributed by the ', h('strong', '', 'Everything and Nothing Istitute Publishing Division'), issue.imprint ? '\n' + issue.imprint : '')));
  $('measure').append(s); return s;
}
function figure(f, width){
  const img = h('img'); img.src = f.url; img.alt = f.caption; img.style.width = width + 'mm'; img.style.height = width * f.h / f.w + 'mm';
  const fig = h('figure', '', img); if (f.caption) fig.append(h('figcaption', '', f.caption));
  return fig;
}
// pour blocks into columns, starting new columns and pages as needed
function pour(blocks, columns, label, head, opening){
  const sheets = []; let free = [], col;
  const next = () => {
    if (!free.length){
      const first = !sheets.length, { s, body } = first && opening ? opening() : sheet(label), cols = h('div', 'cols');
      if (first) body.append(head);
      for (let i = 0; i < columns; i++){ const c = h('div', 'col'); c.full = !first; cols.append(c); free.push(c); }
      body.append(cols); sheets.push(s);
    }
    col = free.shift();
  };
  const fits = () => col.scrollHeight <= col.clientHeight + 1;
  const PX = 96 / 25.4;
  next();
  for (let el of blocks){
    for (;;){
      const empty = !col.childElementCount;
      col.append(el);
      if (el.tagName === 'H2' && !empty && col.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom < 12 * PX){ el.remove(); next(); continue; }
      if (fits()) break;
      if (el.tagName === 'P'){
        const t = el.textContent.split(/(\s+)/); let lo = 0, hi = t.length;
        while (lo < hi - 1){ const m = (lo + hi) >> 1; el.textContent = t.slice(0, m).join(''); if (fits()) lo = m; else hi = m; }
        if (empty && col.full && !lo) lo = 1;
        if (lo > 6 || (lo && empty)){
          el.textContent = t.slice(0, lo).join('').trimEnd();
          const rest = t.slice(lo).join('').trimStart();
          if (rest) el.classList.add('cut');
          next(); if (!rest) break;
          el = h('p', '', rest); continue;
        }
        el.textContent = t.join('');
      }
      if (empty && col.full) break;                    // taller than a page: leave it
      el.remove(); next();
    }
  }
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
function partSheets(p, opening){
  const label = opening ? 'Editorial' : p.section;
  const blocks = paras(p.text).map(t => /^#+\s/.test(t) ? h('h2', '', t.replace(/^#+\s+/, '')) : h('p', '', t));
  const colW = (182 - 6 * (p.columns - 1)) / p.columns, count = blocks.length, out = [];
  for (let i = 0; i <= count; i++){
    for (const f of p.photos) if (f.place === 'text' && Math.min(f.after, count) === i) out.push(figure(f, Math.min(colW, 110 * f.w / f.h)));
    if (i < count) out.push(blocks[i]);
  }
  const head = h('div', 'head', h('h1', '', p.title || 'Title'));
  if (p.subtitle) head.append(h('p', 'sub', p.subtitle));
  if (p.author) head.append(h('p', 'by', 'by ' + p.author));
  const bare = !opening && !out.length && p.photos.length;      // photos only: the title goes on the first collage page
  const sheets = bare ? [] : pour(out, p.columns, label, head, opening), col = p.photos.filter(f => f.place === 'collage');
  for (let i = 0; i < col.length; i += p.perPage) sheets.push(collage(col.slice(i, i + p.perPage), label, bare && !i && head));
  return sheets;
}
function issueSheets(){ return [...partSheets(issue.editorial, cover), ...issue.parts.flatMap(p => partSheets(p)), back()]; }
function render(){
  $('measure').replaceChildren();
  const sheets = view === 'contribute' ? partSheets(draft) : issueSheets();
  sheets.forEach((s, i) => { const no = s.querySelector('.no'); if (no) no.textContent = String(i + 1); });
  const box = $('preview'), top = box.scrollTop;
  box.replaceChildren(...sheets.map(s => h('div', 'wrap', s)));
  fitPreview(); box.scrollTop = top; $('measure').replaceChildren();
}
function fitPreview(){ const w = $('preview').clientWidth - 44; document.documentElement.style.setProperty('--s', Math.min(1, w / (210 * 96 / 25.4))); }
let timer; const later = () => { clearTimeout(timer); timer = setTimeout(() => { render(); keep(); showSize(); }, view === 'editor' ? 500 : 250); };
const now = () => { clearTimeout(timer); render(); };
function showSize(){
  const b = draft.photos.reduce((a, f) => a + f.blob.size * 4 / 3, draft.text.length);
  $('size').textContent = b > MAIL_LIMIT ? `It is now about ${Math.round(b / 1e6)} MB, which may be too large for email. Remove some photos or split it into two files.` : b > 1e5 ? `It is now about ${(b / 1e6).toFixed(1)} MB.` : '';
}

// ---------------------------------------------------------------- forms
const FIELDS = { fSection:'section', fTitle:'title', fSubtitle:'subtitle', fAuthor:'author', fText:'text', fColumns:'columns', fPerPage:'perPage' };
for (const [id, key] of Object.entries(FIELDS)) $(id).addEventListener('input', () => {
  const p = current(); if (!p) return;
  p[key] = key === 'columns' || key === 'perPage' ? +$(id).value : $(id).value;
  if (view === 'editor') listParts(); later();
});
$('fText').addEventListener('change', () => listPhotos());
function button(text, label, fn, off){ const b = h('button', '', text); b.type = 'button'; b.disabled = !!off; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; }
const move = (a, i, d) => { const [x] = a.splice(i, 1); a.splice(i + d, 0, x); };
function listPhotos(){
  const p = current(); if (!p) return;
  const count = paras(p.text).length;
  $('photos').replaceChildren(...p.photos.map((f, i) => {
    const img = h('img'); img.src = f.url; img.alt = '';
    const cap = h('input'); cap.value = f.caption; cap.maxLength = 1000; cap.addEventListener('input', () => { f.caption = cap.value; later(); });
    const sel = h('select'); sel.append(new Option('On a collage page', 'c'), new Option('In the text, at the start', '0'));
    for (let k = 1; k <= count; k++) sel.append(new Option(`In the text, after paragraph ${k}`, String(k)));
    sel.value = f.place === 'collage' ? 'c' : String(Math.min(f.after, count));
    sel.addEventListener('change', () => { f.place = sel.value === 'c' ? 'collage' : 'text'; f.after = sel.value === 'c' ? 0 : +sel.value; later(); });
    const redo = () => { listPhotos(); later(); };
    return h('li', '', img, h('div', '', h('label', '', 'Caption', cap), h('label', '', 'Place', sel), h('div', 'tools',
      button('↑', `Move photo ${i + 1} up`, () => { move(p.photos, i, -1); redo(); }, !i), button('↓', `Move photo ${i + 1} down`, () => { move(p.photos, i, 1); redo(); }, i === p.photos.length - 1),
      button('Remove', `Remove photo ${i + 1}`, () => { p.photos.splice(i, 1); redo(); }))));
  }));
}
function fill(){ const p = current(); $('form').hidden = !p; if (!p) return; for (const [id, key] of Object.entries(FIELDS)) $(id).value = p[key]; listPhotos(); }
function listParts(){
  const row = (p, name, tools) => { const li = h('li', p === editing ? 'on' : '', h('strong', '', p.title || 'Untitled'), h('span', 'opt', name), h('div', 'tools', button('Edit', `Edit ${p.title}`, () => edit(p)), ...tools)); return li; };
  const redo = () => { listParts(); later(); };
  $('parts').replaceChildren(row(issue.editorial, issue.editorial.author || 'by the editors', []), ...issue.parts.map((p, i) => row(p, p.author, [
    button('↑', `Move ${p.title} up`, () => { move(issue.parts, i, -1); redo(); }, !i), button('↓', `Move ${p.title} down`, () => { move(issue.parts, i, 1); redo(); }, i === issue.parts.length - 1),
    button('Remove', `Remove ${p.title}`, () => { if (!confirm(`Remove "${p.title || 'Untitled'}" from this issue?`)) return; issue.parts.splice(i, 1); if (editing === p) edit(null); redo(); })])));
}
function edit(p){ editing = p; $('formTitle').textContent = p === issue.editorial ? 'Edit the editorial' : 'Edit this contribution'; fill(); listParts(); if (p) $('form').scrollIntoView({ block:'start' }); }
function show(){
  clearTimeout(timer); view = location.hash === '#editor' ? 'editor' : 'contribute'; editing = null; say('');
  const ed = view === 'editor';
  $('viewEditor').hidden = !ed; $('viewContribute').hidden = ed; $('formDone').hidden = !ed;
  document.querySelectorAll('[data-view]').forEach(a => a.dataset.view === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('formTitle').textContent = 'Make your pages';
  if (ed){ $('issueNo').value = issue.no; $('issueDate').value = issue.date; $('issueImprint').value = issue.imprint; listSpecials(); listParts(); }
  fill(); render(); showSize();
}
$('formDone').addEventListener('click', () => edit(null));
$('issueNo').addEventListener('input', () => { issue.no = $('issueNo').value; later(); });
$('issueDate').addEventListener('input', () => { issue.date = $('issueDate').value; later(); });

$('issueImprint').addEventListener('input', () => { issue.imprint = $('issueImprint').value; later(); });
function listSpecials(){
  $('specials').replaceChildren(...[['coverPhoto', 'Cover photo'], ['backPhoto', 'Back page photo']].map(([key, name]) => {
    const f = issue[key], input = h('input'); input.type = 'file'; input.accept = 'image/*';
    picker(input, null, async ([file]) => { try { issue[key] = { ...await readPhoto(file), caption: f ? f.caption : '' }; say(''); } catch { say('This browser cannot read that photo. Save it as JPEG and try again.', true); } listSpecials(); later(); });
    const box = h('div', '', h('label', 'btn', (f ? 'Replace ' : 'Choose ') + name.toLowerCase(), input));
    if (!f) return h('div', 'special', box);
    const img = h('img'); img.src = f.url; img.alt = '';
    const cap = h('input'); cap.value = f.caption; cap.maxLength = 1000; cap.addEventListener('input', () => { f.caption = cap.value; later(); });
    box.append(h('label', '', name + ' caption', cap), button('Remove', 'Remove ' + name.toLowerCase(), () => { issue[key] = null; listSpecials(); later(); }));
    return h('div', 'special', img, box);
  }));
}

// ---------------------------------------------------------------- files
function picker(input, drop, fn){
  input.addEventListener('change', async () => { const files = [...input.files]; input.value = ''; if (files.length) await fn(files); });
  if (!drop) return;
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); fn([...e.dataTransfer.files]); });
}
for (const t of ['dragover', 'drop']) addEventListener(t, e => e.preventDefault());   // a missed drop must not leave the page
function download(obj, name){
  const a = h('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type:'application/json' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const safeName = s => s.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50);
const readJson = async (file, kind) => { const o = JSON.parse(await file.text()); if (!o || o.format !== kind) throw new Error('wrong kind of file'); return o; };
const hasContent = p => !!(p.title || p.text || p.photos.length);

picker($('fPhotos'), $('dropPhotos'), async files => {
  const p = current(), bad = []; if (!p) return; say('Reading photos…');
  for (const f of files) try { p.photos.push(await readPhoto(f)); } catch { bad.push(f.name); }
  say(bad.length ? `This browser cannot read: ${bad.join(', ')}. Save them as JPEG and try again.` : '', true);
  if (p === current()) listPhotos(); later();
});
const complete = () => { const ok = draft.title.trim() && draft.author.trim(); if (!ok) say('Please fill in the title and the author first.', true); return ok; };
const draftName = () => `EGN_${safeName(draft.author)}_${safeName(draft.title)}`;
const packDraft = async () => ({ format:'egn-contribution', version:1, ...await packPart(draft) });
// Phones can hand a file to the mail app. Elsewhere a website cannot attach files, so save it and open an email.
const ADDRESS = ['everythingnothingistitute', 'gmail.com'].join('@');
$('send').addEventListener('click', async () => {
  if (!complete()) return;
  const subject = `European Governews: ${draft.title} (${draft.author})`, data = JSON.stringify(await packDraft());
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare){
    const file = [['.json', 'application/json'], ['.txt', 'text/plain']].map(([end, type]) => new File([data], draftName() + end, { type })).find(f => navigator.canShare({ files:[f] }));
    if (file) try {
      await navigator.share({ files:[file], title:subject, text:`For ${ADDRESS}` });
      return say(`If you chose your mail app, check that it goes to ${ADDRESS}.`);
    } catch (e){
      if (e.name === 'AbortError') return say('Not sent.');
    }
  }
  download(JSON.parse(data), draftName() + '.json');
  const a = h('a'); a.href = `mailto:${ADDRESS}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`Please attach the file ${draftName()}.json from your downloads.`)}`; a.click();
  say(`The file is in your downloads. Attach it to the email that just opened. If none opened, write to ${ADDRESS}.`);
});
$('save').addEventListener('click', async () => {
  if (!complete()) return;
  download(await packDraft(), draftName() + '.json');
  say('Saved to your downloads. Now attach the file to an email to the editors.');
});
picker($('open'), null, async ([f]) => {
  if (hasContent(draft) && !confirm('Replace your current draft with this file?')) return;
  try { draft = await unpackPart(await readJson(f, 'egn-contribution')); fill(); later(); say('Opened.'); } catch { say('That is not a readable contribution file.', true); }
});
$('clear').addEventListener('click', async () => { if (!confirm('Delete your draft from this browser?')) return; clearTimeout(timer); draft = newPart(); await store('readwrite', s => s.delete('draft')); fill(); now(); showSize(); say('Draft deleted.'); });
picker($('importFiles'), $('dropFiles'), async files => {
  const bad = []; let n = 0; say('Reading files…');
  for (const f of files) try { issue.parts.push(await unpackPart(await readJson(f, 'egn-contribution'))); n++; } catch { bad.push(f.name); }
  listParts(); later(); say(`${n} added.` + (bad.length ? ` Not readable: ${bad.join(', ')}` : ''), bad.length);
});
$('issueSave').addEventListener('click', async () => {
  const parts = []; for (const p of issue.parts) parts.push(await packPart(p));
  download({ format:'egn-issue', version:1, no:issue.no, date:issue.date, imprint:issue.imprint, coverPhoto: await packPhoto(issue.coverPhoto), backPhoto: await packPhoto(issue.backPhoto), editorial: await packPart(issue.editorial), parts }, `EGN-issue_${safeName(issue.no) || 'draft'}.json`);
});
picker($('issueOpen'), null, async ([f]) => {
  if ((issue.parts.length || hasContent({ ...issue.editorial, title:'' })) && !confirm('Replace the current issue with this file?')) return;
  try {
    const o = await readJson(f, 'egn-issue'), parts = []; for (const p of Array.isArray(o.parts) ? o.parts : []) parts.push(await unpackPart(p));
    issue = { no:str(o.no, 40), date:str(o.date, 80), imprint:str(o.imprint, 2000), coverPhoto: o.coverPhoto ? await unpackPhoto(o.coverPhoto) : null, backPhoto: o.backPhoto ? await unpackPhoto(o.backPhoto) : null, editorial: await unpackPart(o.editorial), parts }; show(); later(); say('Opened.');
  } catch { say('That is not a readable working file.', true); }
});
$('issueClear').addEventListener('click', async () => { if (!confirm('Delete this issue from this browser? Contribution files you saved are not affected.')) return; clearTimeout(timer); issue = newIssue(); await store('readwrite', s => s.delete('issue')); show(); });
$('issuePdf').addEventListener('click', async () => {
  now(); await Promise.all([...$('preview').querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  const t = document.title; document.title = 'European-Governews_' + (safeName(issue.no) || 'draft'); print(); document.title = t;
});

// invented example, pictures drawn on the spot
$('example').addEventListener('click', () => {
  if (hasContent(draft) && !confirm('Replace your current draft with the example?')) return;
  const pic = (w, hh, a, b) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, w, hh); g.fillStyle = b; g.beginPath(); g.moveTo(0, hh); g.lineTo(w * .35, hh * .35); g.lineTo(w * .6, hh * .7); g.lineTo(w * .8, hh * .5); g.lineTo(w, hh); g.fill(); g.fillStyle = '#ffcc00'; g.beginPath(); g.arc(w * .75, hh * .22, Math.min(w, hh) * .09, 0, 7); g.fill(); return photo(toJpeg(c, .85), w, hh); };
  const s = 'This is an invented example. It shows how your text flows through the columns and on to the next page when there is more of it. ';
  draft = { title:'A week by the sea', subtitle:'Notes from an invented holiday', author:'Example Person', section:SECTIONS[0], columns:3, perPage:5,
    text:[s.repeat(3), s.repeat(4), '# The second day', s.repeat(5), s.repeat(3), '# The way back', s.repeat(4)].join('\n\n'),
    photos: [pic(1200, 800, '#9fc2ff', '#1f4fb8'), pic(800, 1100, '#cfe3ff', '#3a5c26'), pic(1200, 800, '#f2d47e', '#9c4829'), pic(1000, 1000, '#78d1c6', '#1a5a94'), pic(1400, 800, '#e2f4ec', '#4e7830'), pic(1200, 900, '#f4c7a9', '#665d55')] };
  ['The view from the train', 'First hill', 'Evening', 'The harbour, before the boats came back', 'Second hill', 'Last day'].forEach((t, i) => { draft.photos[i].caption = t; });
  Object.assign(draft.photos[0], { place:'text', after:1 }); fill(); later();
});

// ---------------------------------------------------------------- start
addEventListener('hashchange', show);
addEventListener('resize', fitPreview);
document.fonts.addEventListener('loadingdone', () => later());       // page breaks depend on the real fonts
const coverMap = new Image(); coverMap.src = '../europe-map.png';   // fetched now, so that the page works offline later
(async () => {
  await Promise.all(['400 1em "EGN Serif"', '300 1em "EGN Sans"', '400 1em "EGN Sans"', '700 1em "EGN Sans"'].map(f => document.fonts.load(f, 'AaĀāΩЖ').catch(() => {})));
  const d = await store('readonly', s => s.get('draft')), i = await store('readonly', s => s.get('issue'));
  if (d) draft = wake(d);
  if (i) issue = { ...newIssue(), ...i, coverPhoto: withUrl(i.coverPhoto), backPhoto: withUrl(i.backPhoto), editorial: wake(i.editorial), parts: i.parts.map(wake) };
  show();
})();
