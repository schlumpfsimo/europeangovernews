'use strict';
// A door for the look of it, not a lock: this page is an empty tool and everything in it is public code.
(() => {
  const gate = document.getElementById('gate'), box = document.getElementById('word'), rest = [document.querySelector('.top'), document.querySelector('main')];
  const open = () => { gate.remove(); rest.forEach(e => { e.inert = false; }); };
  let known = false; try { known = sessionStorage.getItem('egn-open') === '1'; } catch { /* no storage: ask every time */ }
  if (known) return open();
  rest.forEach(e => { e.inert = true; }); box.focus();
  const KEY = '6872f1472f46d0319378e0a707813d5e17630a1436a03a602c5a8bccec1a8ad0';
  gate.addEventListener('submit', async e => {
    e.preventDefault();
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('egn:' + box.value.trim()));
    if ([...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('') === KEY){ try { sessionStorage.setItem('egn-open', '1'); } catch { /* fine */ } return open(); }
    box.value = ''; gate.classList.remove('no'); void gate.offsetWidth; gate.classList.add('no'); box.focus();
  });
})();
