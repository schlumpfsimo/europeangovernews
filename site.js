'use strict';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const NS = 'http://www.w3.org/2000/svg';
const add = (parent, tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.append(e); return e; };

// ---- places that twinkle on the map. Positions in map pixels, from tools/build-map.mjs; the first is the strongest.
const CITIES = [[91, 121], [94, 114], [91, 114], [134, 131], [107, 140], [57, 100], [122, 113], [101, 140], [104, 141], [119, 152], [115, 161]];
// the tilted star of the logo, n = its radius in map pixels
const STAR = Array.from({ length: 10 }, (_, i) => { const q = i % 2 ? .45 : 1, a = (i * 36 - 90) * Math.PI / 180, v = q * Math.sin(a) * .78; return [q * Math.cos(a) - v * .65, v]; });
const star = (x, y, n) => n < .3 ? '' : 'M' + STAR.map(([u, v]) => `${(x + .5 + u * n).toFixed(2)} ${(y + .5 + v * n).toFixed(2)}`).join('L') + 'z';
const hero = document.getElementById('hero'), sky = document.getElementById('sky');
const lights = CITIES.map(([x, y], i) => ({ x, y, e: add(sky, 'path', {}), chief: !i, t: -1 }));
// all of it is chance: when a place lights up, how large and how fast. The first is larger and comes more often.
const any = (a, b) => a + Math.random() * (b - a);
function twinkle(){
  for (const l of lights){
    if (l.t < 0){
      l.e.setAttribute('d', ''); if (Math.random() > (l.chief ? .05 : .018)) continue;
      l.t = 0; l.speed = any(.03, .11); l.size = l.chief ? any(5.5, 8.5) : any(1.8, 4.2);
    }
    l.e.setAttribute('d', star(l.x, l.y, Math.sin(l.t * Math.PI) * l.size));
    l.t += l.speed; if (l.t > 1) l.t = -1;
  }
}
let timer = null;
function light(on){
  clearInterval(timer); timer = null;
  if (!on) return lights.forEach(l => { l.t = -1; l.e.setAttribute('d', ''); });
  if (calm.matches) return lights.forEach(l => l.e.setAttribute('d', star(l.x, l.y, l.chief ? 6.5 : 3)));
  twinkle(); timer = setInterval(twinkle, 40);
}
if (matchMedia('(hover: hover)').matches){
  hero.addEventListener('pointerenter', () => light(true)); hero.addEventListener('pointerleave', () => light(false));
} else new IntersectionObserver(([e]) => light(e.isIntersecting), { threshold: .2 }).observe(hero);      // no mouse: twinkle while in view

// ---- twelve stars fly around "Submit", behind it at the top, in front at the bottom; the same orbit as in the logo
const behind = document.getElementById('behind'), before = document.getElementById('before');
const RX = 372, RY = 108, TILT = -13 * Math.PI / 180, points = [];
for (let i = 0; i < 10; i++){ const q = i % 2 ? 20.7 : 46, a = (i * 36 - 90) * Math.PI / 180, v = q * Math.sin(a) * .78; points.push((q * Math.cos(a) - v * .65).toFixed(1) + ',' + v.toFixed(1)); }
const stars = Array.from({ length: 12 }, () => add(behind, 'polygon', { points: points.join(' ') }));
const LEN = [0]; for (let i = 1; i <= 720; i++){ const a = (i - .5) * Math.PI / 360; LEN.push(LEN[i - 1] + Math.hypot(RX * Math.cos(a), RY * Math.sin(a))); }
let phase = .5 / 12, boost = 0, last = 0, seen = false;
function place(){
  stars.forEach((s, i) => {
    const want = ((phase + i / 12) % 1) * LEN[720]; let lo = 0, hi = 720; while (lo < hi){ const m = (lo + hi) >> 1; if (LEN[m] < want) lo = m + 1; else hi = m; }
    const a = lo * Math.PI / 360, u = RX * Math.sin(a), v = RY * Math.cos(a), near = v >= 0, k = 1 + .3 * v / RY;
    if (s.parentNode !== (near ? before : behind)) (near ? before : behind).append(s);
    s.setAttribute('transform', `translate(${(380 + u * Math.cos(TILT) - v * Math.sin(TILT)).toFixed(1)} ${(184 + u * Math.sin(TILT) + v * Math.cos(TILT)).toFixed(1)}) rotate(-13) scale(${k.toFixed(3)})`);
  });
}
function fly(now){
  if (!seen) return;
  const dt = Math.min(now - last, 60); last = now;
  const kick = boost * (1 - Math.exp(-dt / 350)); boost -= kick;
  phase = (phase + dt / 26000 + kick) % 1; place(); requestAnimationFrame(fly);
}
place();
if (!calm.matches){
  new IntersectionObserver(([e]) => { const was = seen; seen = e.isIntersecting; if (seen && !was){ last = performance.now(); requestAnimationFrame(fly); } }).observe(document.getElementById('submit'));
  document.addEventListener('click', () => { boost += 1; });                 // every click still sends the stars round once
  document.getElementById('submit').addEventListener('pointerenter', () => { boost += .35; });
}

// ---- deadlines: the next one is marked, with the days left
const today = new Date(); today.setHours(0, 0, 0, 0); let next = true;
for (const li of document.querySelectorAll('.deadlines li')){
  const [y, m, d] = li.dataset.date.split('-').map(Number), days = Math.round((new Date(y, m - 1, d) - today) / 864e5), left = li.querySelector('.left');
  if (days < 0){ li.classList.add('past'); continue; }
  if (next){ li.classList.add('next'); next = false; }
  left.textContent = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${left.textContent.split(' ')[0]}, in ${days} days`;
}

const mail = 'mailto:' + ['everythingnothingistitute', 'gmail.com'].join('@'), yes = 'I want to continue European Governews';
document.getElementById('mail').href = mail;
const write = document.getElementById('write'); write.replaceChildren(mail.slice(7, mail.indexOf('@')), document.createElement('wbr'), mail.slice(mail.indexOf('@')));      // may only break before the @
 write.href = mail;
document.getElementById('goOn').href = `${mail}?subject=${encodeURIComponent(yes)}&body=${encodeURIComponent(yes + '.')}`;

// ---- the question over the page: until the first deadline, until answered, and once per visit
const ask = document.getElementById('continue'), note = (where, v) => { try { return v ? where.setItem('egn-continue', v) : where.getItem('egn-continue'); } catch { return null; } };
if (new Date() < new Date('2027-01-16T00:00') && !location.hash && !note(localStorage) && !note(sessionStorage)){ ask.showModal(); ask.focus(); }
ask.addEventListener('close', () => note(sessionStorage, 'later'));
ask.addEventListener('click', e => { const r = ask.getBoundingClientRect(); if (e.target === ask && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) ask.close(); });      // beside the window
document.getElementById('later').addEventListener('click', () => ask.close());
document.getElementById('goOn').addEventListener('click', () => note(localStorage, 'yes'));
