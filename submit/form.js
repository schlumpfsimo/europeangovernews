'use strict';
// The form for contributors: a report, full pages, one-liners. common.js and prompts.js are loaded first.
const KINDS = {                                        // what each full page asks for
  Recipe: { title:'Name of the dish', side:'Ingredients', hint:'one per line, and for how many', text:'What to do' },
  Film:   { title:'Title of the film', side:'Facts', hint:'director, country, year, length', text:'Why watch it' },
  Travel: { title:'The place', side:'Facts', hint:'how to get there, where to sleep', text:'Why go there' },
  Book:   { title:'Title of the book', side:'Facts', hint:'author, year, language', text:'Why read it' },
  Music:  { title:'Song, album or concert', side:'Facts', hint:'who, when, where', text:'Why listen to it' },
};
const REPORT = { title:'Title', text:'Your text' };
const newPage = section => ({ section, title:'', subtitle:'', side:'', text:'', photos:[] });
const newEntry = () => ({ author:'', report:newPage(SECTIONS[0]), pages:[], answers:{} });
let entry = newEntry(), timer;
const keep = () => store('readwrite', s => s.put({ ...entry, report:{ ...entry.report, photos:entry.report.photos.map(noUrl) }, pages:entry.pages.map(p => ({ ...p, photos:p.photos.map(noUrl) })) }, 'entry'));
const later = () => { clearTimeout(timer); timer = setTimeout(() => { keep(); sum(); }, 250); };

// ---------------------------------------------------------------- fields
function field(text, hint, tag, p, key, rows){
  const e = h(tag), count = h('span', 'count'); e.value = p[key]; if (rows) e.rows = rows; e.maxLength = tag === 'input' ? 300 : 200000;
  const words = () => { const n = e.value.trim() ? e.value.trim().split(/\s+/).length : 0; count.textContent = key === 'text' && n ? `${n} words` : ''; };
  e.addEventListener('input', () => { p[key] = e.value; e.classList.remove('missing'); words(); later(); }); words();
  e.dataset.key = key; return h('label', key === 'title' ? 'title' : '', text, ...(hint ? [' ', h('span', 'opt', hint)] : []), count, e);
}
function photos(p){
  const list = h('ol', 'photos'), input = h('input'), drop = h('label', 'drop', 'Add photos', input); input.type = 'file'; input.accept = 'image/*'; input.multiple = true;
  const draw = () => { list.replaceChildren(...p.photos.map((f, i) => {
    const img = h('img'), cap = h('input'); img.src = f.url; img.alt = ''; cap.value = f.caption; cap.maxLength = 1000; cap.placeholder = 'Caption'; cap.setAttribute('aria-label', `Caption of photo ${i + 1}`);
    const mark = () => cap.classList.toggle('empty', !cap.value.trim()); mark(); cap.addEventListener('input', () => { f.caption = cap.value; mark(); later(); });
    const redo = fn => () => { fn(); draw(); later(); };
    return h('li', '', img, cap, h('div', 'tools', button('←', `Move photo ${i + 1} forward`, redo(() => move(p.photos, i, -1)), !i), button('→', `Move photo ${i + 1} back`, redo(() => move(p.photos, i, 1)), i === p.photos.length - 1), button('Remove', `Remove photo ${i + 1}`, redo(() => p.photos.splice(i, 1)))));
  })); };
  picker(input, drop, async files => {
    const bad = []; say('Reading photos…');
    for (const f of files) try { p.photos.push(await readPhoto(f)); } catch { bad.push(f.name); }
    say(bad.length ? `This browser cannot read: ${bad.join(', ')}. Save them as JPEG and try again.` : '', true); draw(); later();
  });
  draw(); return h('div', '', drop, h('p', 'ten', 'Your ten best are enough.'), list);
}
function drawReport(){
  const p = entry.report;
  $('reportFields').replaceChildren(h('div', 'fields', field(REPORT.title, '', 'input', p, 'title'), field('Subtitle', 'optional', 'input', p, 'subtitle'), field(REPORT.text, 'plain text, an empty line starts a new paragraph', 'textarea', p, 'text', 14), photos(p)));
}
function drawPages(){
  $('pageList').replaceChildren(...entry.pages.map((p, i) => {
    const k = KINDS[p.section], box = h('article', 'page', h('header', '', h('strong', '', p.section), button('Remove this page', `Remove ${p.section}`, () => { if ((p.title || p.text || p.side || p.photos.length) && !confirm(`Remove this page (${p.section})?`)) return; entry.pages.splice(i, 1); drawPages(); later(); })),
      h('div', 'fields', field(k.title, '', 'input', p, 'title'), h('div', 'two', field(k.side, k.hint, 'textarea', p, 'side', 7), field(k.text, '', 'textarea', p, 'text', 7)), photos(p)));
    return box;
  }));
}
function drawAnswers(){
  const all = [...PROMPTS, ...Object.keys(entry.answers).filter(q => entry.answers[q].trim() && !PROMPTS.includes(q))];      // keep answers to earlier questions
  $('answers').replaceChildren(...all.map(q => { const a = h('textarea'); a.rows = 2; a.maxLength = 5000; a.value = entry.answers[q] || ''; a.addEventListener('input', () => { entry.answers[q] = a.value; later(); }); return h('label', 'answer', q, a); }));
}
$('kinds').append(...Object.keys(KINDS).map(k => button(k, `Add a page: ${k}`, () => { entry.pages.push(newPage(k)); drawPages(); later(); const last = $('pageList').lastElementChild; last.scrollIntoView({ block:'start' }); last.querySelector('input').focus({ preventScroll:true }); })));
on('author', 'input', () => { entry.author = $('author').value; $('author').classList.remove('missing'); later(); });
function draw(){ $('author').value = entry.author; drawReport(); drawPages(); drawAnswers(); sum(); }

// ---------------------------------------------------------------- what is in it
const filled = p => !!(p.title.trim() || p.subtitle.trim() || p.side.trim() || p.text.trim() || p.photos.length);
const given = () => Object.entries(entry.answers).filter(([, t]) => t.trim());
function sum(){
  const n = (k, one, many) => k ? [`${k} ${k === 1 ? one : many}`] : [], ph = [entry.report, ...entry.pages].flatMap(p => p.photos);
  const list = [...(filled(entry.report) ? ['your report'] : []), ...n(entry.pages.filter(filled).length, 'full page', 'full pages'), ...n(given().length, 'one-liner', 'one-liners'), ...n(ph.length, 'photo', 'photos')];
  $('summary').textContent = list.length ? 'In your file: ' + list.join(', ') + '.' : 'There is nothing to send yet.';
  const b = ph.reduce((a, f) => a + f.data.length, 0);
  $('size').textContent = b > MAIL_LIMIT ? `It is now about ${Math.round(b / 1e6)} MB, which may be too large for email. Please remove some photos.` : b > 1e5 ? `It is now about ${(b / 1e6).toFixed(1)} MB.` : '';
}
function pack(){
  const part = p => packPart({ ...newPart(), section:p.section, title:p.title, subtitle:p.subtitle, side:p.side, author:entry.author, blocks:paragraphs(p.text).map(text => ({ t:'p', text })), photos:p.photos });
  const parts = [entry.report, ...entry.pages].filter(filled).map(part), acquis = given().map(([title, text]) => ({ title, text }));
  if (acquis.length){ if (!parts.length) parts.push(packPart({ ...newPart(), author:entry.author })); parts[0].acquis = acquis; }
  return { format:'egn-contribution', version:3, author:entry.author, parts };
}
async function unpack(o){                              // also files and drafts from before the form
  const e = newEntry(); let report = false;
  for (const p of await unpackFile(o)){
    e.author ||= p.author; for (const a of p.acquis) e.answers[a.title || 'Common Market'] = a.text;
    const q = { ...newPage(p.section), title:oneLine(p.title), subtitle:p.subtitle, side:p.side, text:p.blocks.filter(b => b.t !== 'img').map(b => b.text).join('\n\n'), photos:[...p.blocks.filter(b => b.t === 'img').map(b => b.f), ...p.photos] };
    if (!filled(q)) continue;
    if (!isExtra(p) && !report){ e.report = q; report = true; } else e.pages.push(isExtra(p) ? q : { ...q, section:'Travel' });
  }
  return e;
}
const oneLine = t => t.trim().replace(/\s+/g, ' ');
function complete(){
  document.querySelectorAll('.missing').forEach(e => e.classList.remove('missing'));
  const miss = (e, text) => { e.classList.add('missing'); e.focus(); say(text, true); return false; };
  if (!entry.author.trim()) return miss($('author'), 'Please fill in your name first.');
  const all = [[entry.report, $('reportFields')], ...entry.pages.map((p, i) => [p, $('pageList').children[i]])].filter(([p]) => filled(p));
  if (!all.length && !given().length){ say('There is nothing to send yet.', true); return false; }
  for (const [p, box] of all) if (!p.title.trim()) return miss(box.querySelector('[data-key=title]'), isExtra(p) ? `The page "${p.section}" needs a title.` : 'Your report needs a title.');
  const bare = all.flatMap(([p]) => p.photos).filter(f => !f.caption.trim()).length;
  return !bare || confirm(bare === 1 ? 'One photo has no caption yet. Send it anyway?' : `${bare} photos have no caption yet. Send them anyway?`);
}

// ---------------------------------------------------------------- sending
// Phones can hand a file to the mail app. Elsewhere a website cannot attach files: save it, then offer ways to write the email.
const fileName = () => `EGN_${safeName(entry.author)}_${safeName(oneLine(entry.report.title || entry.pages.find(filled)?.title || COMMON))}`;
const subject = () => `European Governews: contribution by ${oneLine(entry.author)}`;
let fileUrl = null;
function link(text, href){ const a = h('a', 'btn', text); a.href = href; return a; }
function handOver(data){                               // real links stay on the page, in case the browser blocks the automatic download
  const name = fileName() + '.json', text = `Attached: ${name}`, q = encodeURIComponent;
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(new Blob([data], { type:'application/json' }));
  const file = link('Save the file again', fileUrl); file.download = name;
  const gmail = link('Write in Gmail', `https://mail.google.com/mail/?view=cm&fs=1&to=${q(ADDRESS)}&su=${q(subject())}&body=${q(text)}`); gmail.target = '_blank'; gmail.rel = 'noopener noreferrer';
  const to = h('strong', '', ADDRESS), copy = button('Copy address', '', async () => { try { await navigator.clipboard.writeText(ADDRESS); copy.textContent = 'Copied'; } catch { getSelection().selectAllChildren(to); } });
  $('handover').replaceChildren(h('ol', '',
    h('li', '', h('p', '', 'The file ', h('strong', '', name), ' is in your downloads.'), h('div', 'tools', file)),
    h('li', '', h('p', '', 'Write an email to ', to, ' and attach the file.'), h('div', 'tools', link('Write in my mail program', `mailto:${ADDRESS}?subject=${q(subject())}&body=${q(text)}`), gmail, copy))));
  $('handover').hidden = false; file.click(); say(''); $('handover').scrollIntoView({ block:'center' });
}
on('sendNow', 'click', guarded(async () => {
  if (!complete()) return;
  const data = JSON.stringify(pack());
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare){
    const file = [['.json', 'application/json'], ['.txt', 'text/plain']].map(([end, type]) => new File([data], fileName() + end, { type })).find(f => navigator.canShare({ files:[f] }));
    if (file) try {
      await navigator.share({ files:[file], title:subject(), text:`For ${ADDRESS}` });
      return say(`If you chose your mail app, check that it goes to ${ADDRESS}.`);
    } catch (e){ if (e.name === 'AbortError') return say('Not sent.'); }
  }
  handOver(data);
}));
on('save', 'click', guarded(() => { if (complete()) handOver(JSON.stringify(pack())); }));
const busy = () => filled(entry.report) || entry.pages.some(filled) || given().length;
picker($('open'), null, async ([f]) => {
  if (busy() && !confirm('Replace what is here with this file?')) return;
  try { entry = await unpack(await readJson(f, 'egn-contribution')); draw(); later(); say('Opened.'); } catch { say('That is not a readable contribution file.', true); }
});
on('clear', 'click', async () => { if (!confirm('Delete everything you wrote here from this browser?')) return; clearTimeout(timer); entry = newEntry(); await store('readwrite', s => { s.delete('entry'); return s.delete('draft'); }); draw(); $('handover').hidden = true; say('Deleted.'); });

// ---------------------------------------------------------------- start
(async () => {
  const e = await store('readonly', s => s.get('entry')), old = e ? null : await store('readonly', s => s.get('draft'));
  try {
    if (e) entry = { ...newEntry(), ...e, report:{ ...e.report, photos:e.report.photos.map(withUrl) }, pages:e.pages.map(p => ({ ...p, photos:p.photos.map(withUrl) })) };
    else if (old) entry = await unpack(packPart(wake(await freshen(old))));
  } catch { say('Your last draft could not be read.', true); }
  draw();
})();
