/* Last Bell Scramble: a single-screen classroom platformer for 1 or 2 players (co-op). */
(() => {
'use strict';

// ---------- setup ----------
const W = 960, H = 540, FLOOR = 500, G = 0.55, JUMP = 11.6, MAXFALL = 12;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
function fit() { const d = Math.min(3, Math.max(window.devicePixelRatio || 1, (cv.clientWidth || W) / W)); cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0); } // sharper when full screen
fit(); window.addEventListener('resize', fit);
['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, () => setTimeout(fit, 60)));
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

let INK = '#1f2a44', PAPER = '#f7f9fc', RULE = '#c9d8ee', MARGIN = '#e0525a', PENCIL = '#f2b632', GREEN = '#3a9a4a', BLUE = '#3a7bd5', GREY = '#7d8aa3';
const P_COL = [PENCIL, '#e8608a'], P_TXT = ['#9a6c00', '#c43c6b'];
const FD = '"Bagel Fat One","Arial Black",sans-serif', FH = '"Patrick Hand","Comic Sans MS",cursive';
const rand = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.floor(rand(a, b + 1)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = ri(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- options: volume and accessibility (saved in this browser) ----------
const OPT = { music: .7, sfx: .9, hc: false, calm: !!reduceMotion, sym: false, relax: false, speed: 1, announce: true };
try { Object.assign(OPT, JSON.parse(localStorage.getItem('lbs-opts') || '{}')); } catch (e) { /* storage blocked */ }
OPT.music = clamp(+OPT.music || 0, 0, 1); OPT.sfx = clamp(isFinite(+OPT.sfx) ? +OPT.sfx : .9, 0, 1); OPT.speed = clamp(+OPT.speed || 1, .5, 1);
function saveOpts() { try { localStorage.setItem('lbs-opts', JSON.stringify(OPT)); } catch (e) { /* storage blocked */ } }
function applyOpts() {
  GREY = OPT.hc ? '#3b4458' : '#7d8aa3'; PAPER = OPT.hc ? '#ffffff' : '#f7f9fc';
  if (AC && MUS.g) musicGain();
}
// full screen (the browser may refuse it, for example inside some app views)
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function toggleFullscreen() {
  const el = document.querySelector('.frame') || cv;
  try {
    if (isFull()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { S.fsMsg = 150; return; }
    const pr = req.call(el);
    if (pr && pr.catch) pr.catch(() => { S.fsMsg = 150; });
  } catch (e) { S.fsMsg = 150; }
}
const srEl = document.getElementById('sr');
function announce(msg) { if (!OPT.announce || !srEl) return; srEl.textContent = ''; setTimeout(() => { srEl.textContent = msg; }, 60); }

// ---------- level ----------
const PLAT = [
  { id: 'floor', x: 0, y: 500, w: 960, k: 'floor' },
  { id: 'd1', x: 40, y: 420, w: 140, k: 'desk' }, { id: 'd2', x: 330, y: 410, w: 130, k: 'desk' }, { id: 'd3', x: 640, y: 420, w: 120, k: 'desk' }, { id: 'd4', x: 820, y: 410, w: 120, k: 'desk' },
  { id: 's1', x: 150, y: 325, w: 120, k: 'shelf' }, { id: 's2', x: 470, y: 315, w: 110, k: 'shelf' }, { id: 's3', x: 760, y: 320, w: 120, k: 'shelf' },
  { id: 'u1', x: 20, y: 235, w: 110, k: 'shelf' }, { id: 'u2', x: 300, y: 225, w: 120, k: 'shelf' }, { id: 'u3', x: 610, y: 230, w: 110, k: 'shelf' }, { id: 'u4', x: 850, y: 230, w: 100, k: 'shelf' },
  { id: 't1', x: 140, y: 140, w: 110, k: 'shelf' }, { id: 'top', x: 400, y: 145, w: 160, k: 'top' }, { id: 't3', x: 740, y: 140, w: 110, k: 'shelf' }
];
const PT = 14; // platform thickness
const DEFAULT_PLAT = PLAT.map(p => ({ ...p }));
const SPOTS = [];
function buildSpots() {
  SPOTS.length = 0;
  PLAT.forEach(p => {
    if (p.k === 'floor') { [130, 350, 520, 840].forEach(x => SPOTS.push({ x, y: FLOOR - 26, lvl: FLOOR, pid: 'floor' })); return; }
    const n = p.w >= 140 ? 2 : 1;
    for (let j = 0; j < n; j++) SPOTS.push({ x: p.x + p.w * (j + 1) / (n + 1), y: p.y - 26, lvl: p.y, pid: p.id });
  });
}
function setLayout(list) { PLAT.length = 0; list.forEach(p => PLAT.push({ ...p })); buildSpots(); }
// Random layouts: rows of desks and shelves at fixed heights, random widths and gaps.
// A layout is kept only if every platform can be reached by jumping up from the floor.
function rowPlats(y, n, wmin, wmax, k, x0 = 20, x1 = 940) {
  for (let tries = 0; tries < 60; tries++) {
    const ws = Array.from({ length: n }, () => ri(wmin, wmax)), free = (x1 - x0) - ws.reduce((a, b) => a + b, 0);
    if (free < (n - 1) * 44) continue;
    const wts = Array.from({ length: n + 1 }, () => rand(.5, 1.5)), sum = wts.reduce((a, b) => a + b, 0), gaps = wts.map(w => w / sum * free);
    if (gaps.slice(1, n).some(g => g < 44)) continue;
    let x = x0 + gaps[0]; const out = [];
    ws.forEach((w, i) => { out.push({ x: Math.round(x), y: y + ri(-8, 8), w, k }); x += w + gaps[i + 1]; });
    return out;
  }
  return null;
}
function reachable(list) {
  const seen = new Set([list[0]]); let grew = true;
  while (grew) {
    grew = false;
    for (const b of list) {
      if (seen.has(b)) continue;
      for (const a of seen) { const gap = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w)); if (a.y > b.y && a.y - b.y <= 100 && gap <= 60) { seen.add(b); grew = true; break; } }
    }
  }
  return seen.size === list.length;
}
function genLayout() {
  for (let t = 0; t < 400; t++) {
    const rows = [rowPlats(415, ri(3, 4), 110, 150, 'desk'), rowPlats(325, 3, 105, 140, 'shelf'), rowPlats(235, ri(3, 4), 95, 125, 'shelf'),
      rowPlats(140, 1, 95, 115, 'shelf', 20, 380), rowPlats(140, 1, 95, 115, 'shelf', 580, 940)];
    if (rows.some(r => !r)) continue;
    const list = [{ id: 'floor', x: 0, y: 500, w: 960, k: 'floor' }, ...rows.flat(), { id: 'top', x: 400, y: 145, w: 160, k: 'top' }];
    list.forEach((p, i) => { if (!p.id) p.id = 'p' + i; });
    if (!reachable(list)) continue;
    setLayout(list); return;
  }
  setLayout(DEFAULT_PLAT);
}
buildSpots();
function pickSpots(n, filter) { return shuffle(SPOTS.filter(filter || (() => true))).slice(0, n).map(s => ({ ...s })); }
function resetPlats() { PLAT.forEach(p => { p.gone = false; p.cr = 0; }); }

// ---------- characters ----------
const CH = [
  { name: 'Caryl', club: 'Track Team', ability: 'Runs 30% faster. Power: freezes the clock for 5 seconds.', speed: 5.2, jumps: 1,
    look: { skin: '#8d5a3b', hair: '#1b1b1b', shirt: '#e4473f', pants: '#2a2f45', pack: '#f2b632', style: 'pony', acc: 'headband' } },
  { name: 'Rod', club: 'Mathlete', ability: 'Double jump. Power: reveals every item, or crosses out a wrong quiz answer.', speed: 4, jumps: 2,
    look: { skin: '#f1c9a5', hair: '#6b3e1f', shirt: '#3a7bd5', pants: '#4a4a4a', pack: '#7ac35b', style: 'short', acc: 'glasses' } },
  { name: 'Amber', club: 'Drama Club', ability: 'Cape glide. Power: lamps, dogs and hall monitors ignore her.', speed: 4, jumps: 1, glide: true,
    look: { skin: '#d8a27a', hair: '#3b1f12', shirt: '#8e4ec6', pants: '#2b2b3a', pack: '#f28c28', style: 'long', acc: 'beret', cape: '#d6334b' } },
  { name: 'Louie', club: 'Skate Club', ability: 'Power: skate dash. Nothing can hit him mid-dash.', speed: 4.2, jumps: 1, dash: true,
    look: { skin: '#e9bf94', hair: '#121212', shirt: '#26a69a', pants: '#34495e', pack: '#e0525a', style: 'short', acc: 'beanie' } }
];
const NPC_LOOKS = [
  { skin: '#c68b59', hair: '#2d1a0e', shirt: '#f2b632', pants: '#3b4a6b', pack: '#3a7bd5', style: 'long' },
  { skin: '#f3d2b3', hair: '#d9a441', shirt: '#5cb85c', pants: '#2a2f45', pack: '#e4473f', style: 'pony' },
  { skin: '#7a4b2e', hair: '#111', shirt: '#e88aa0', pants: '#444', pack: '#26a69a', style: 'short' },
  { skin: '#e6b48a', hair: '#5a2e14', shirt: '#4fc3f7', pants: '#37474f', pack: '#8e4ec6', style: 'short', acc: 'glasses' },
  { skin: '#a86b45', hair: '#1a1a1a', shirt: '#ff8a65', pants: '#2b2b3a', pack: '#7ac35b', style: 'long' },
  { skin: '#f0c8a0', hair: '#b5452b', shirt: '#7ac35b', pants: '#3b4a6b', pack: '#f2b632', style: 'pony' }
];
const BLURB = ['Our track star. Runs everywhere, even to the water fountain.', 'The mathlete. Calculates the odds, then jumps twice.', 'Drama club queen. Every entrance is a performance.', 'The skater. Treats every hallway like a skatepark.'];

// ---------- input ----------
// Two controllers. In 1-player mode every key set drives controller 0.
const mkCtrl = () => ({ left: false, right: false, down: false, jump: false, dash: false, act: false, jq: false, dq: false, aq: false, lq: false, rq: false, nq: false });
const CTRL = [mkCtrl(), mkCtrl()];
// Key bindings can be changed in Options → Controls.
const BIND_DEF = { p1: { left: 'KeyA', right: 'KeyD', down: 'KeyS', jump: 'KeyW', dash: 'KeyQ', act: 'KeyE' }, p2: { left: 'ArrowLeft', right: 'ArrowRight', down: 'ArrowDown', jump: 'ArrowUp', dash: 'Slash', act: 'Enter' } };
let BIND = JSON.parse(JSON.stringify(BIND_DEF));
try { const b = JSON.parse(localStorage.getItem('lbs-keys') || 'null'); if (b && b.p1 && b.p2) for (const pp of ['p1', 'p2']) for (const a of Object.keys(BIND_DEF.p1)) if (typeof b[pp][a] === 'string') BIND[pp][a] = b[pp][a]; } catch (e) { /* storage blocked */ }
function saveBinds() { try { localStorage.setItem('lbs-keys', JSON.stringify(BIND)); } catch (e) { /* storage blocked */ } }
const KEYS1 = {}, KEYS2 = {};
function buildKeys() {
  for (const k in KEYS1) delete KEYS1[k]; for (const k in KEYS2) delete KEYS2[k];
  for (const [a, c] of Object.entries(BIND.p1)) KEYS1[c] = a;
  for (const [a, c] of Object.entries(BIND.p2)) KEYS2[c] = a;
  const free = c => !(c in KEYS1) && !(c in KEYS2);
  [['Space', 'jump'], ['ShiftLeft', 'dash']].forEach(([c, a]) => { if (free(c)) KEYS1[c] = a; });
  [['ShiftRight', 'dash'], ['Period', 'act'], ['NumpadEnter', 'act']].forEach(([c, a]) => { if (free(c)) KEYS2[c] = a; });
}
buildKeys();
const EXTRA1 = { KeyZ: 'jump', KeyX: 'dash', KeyK: 'dash' }; // single-player extras
const held = {};
let confirmQ = false, qPick = -1;
const clearQ = () => { for (const c of CTRL) c.jq = c.dq = c.aq = c.lq = c.rq = c.nq = false; };
const anyJq = () => CTRL[0].jq || CTRL[1].jq;

function route(code) {
  if (KEYS1[code]) return [0, KEYS1[code]];
  if (KEYS2[code]) return [S.mode === 2 ? 1 : 0, KEYS2[code]];
  if (S.mode !== 2 && EXTRA1[code]) return [0, EXTRA1[code]];
  return null;
}
function press(ci, act) {
  const c = CTRL[ci];
  if (!c[act]) { if (act === 'jump') c.jq = true; if (act === 'dash') c.dq = true; if (act === 'act') c.aq = true; if (act === 'left') c.lq = true; if (act === 'right') c.rq = true; if (act === 'down') c.nq = true; }
  c[act] = true;
}
function releaseAll() { for (const c of CTRL) for (const k of ['left', 'right', 'down', 'jump', 'dash', 'act']) c[k] = false; for (const k in held) delete held[k]; }

window.addEventListener('keydown', e => {
  if (capturing) { e.preventDefault(); if (!e.repeat) takeBind(e.code); return; }
  if (modalOpen()) { if (e.code === 'Escape') { e.preventDefault(); closeModals(); } return; }
  audioInit();
  const code = e.code;
  if (!e.repeat && code === 'KeyM') muted = !muted;
  if (!e.repeat && code === 'KeyN') toggleMusic();
  if (!e.repeat && code === 'KeyH') { openHow(); return; }
  if (!e.repeat && code === 'KeyO') { openOpts(); return; }
  if (!e.repeat && code === 'KeyF') { toggleFullscreen(); return; }
  if (!e.repeat && code === 'Escape') { e.preventDefault(); onBack(); return; }
  if (!e.repeat && code === 'KeyP' && S.state === 'play' && !S.confirm) { S.paused = !S.paused; S.msel = 0; return; }
  // menu screens: arrows move the highlight, Enter / Space choose
  const items = menuItems();
  if (items) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'KeyW', 'KeyS'].includes(code)) e.preventDefault();
    if (e.repeat) return;
    if (S.state === 'scores' && !S.confirm && (code === 'ArrowLeft' || code === 'ArrowRight')) { S.scoreTab = 3 - S.scoreTab; return; }
    if (S.state === 'levels' && !S.confirm && ['ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(code)) { // card grid: up/down move a whole row
      const up = code === 'ArrowUp' || code === 'KeyW';
      if (S.msel === 9) S.msel = up ? 5 : 9; else if (up) S.msel = S.msel >= 5 ? S.msel - 5 : S.msel; else S.msel = S.msel < 5 ? Math.min(S.msel + 5, 8) : 9;
      return;
    }
    if (code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowLeft') S.msel = (S.msel + items.length - 1) % items.length;
    if (code === 'ArrowDown' || code === 'KeyS' || code === 'ArrowRight') S.msel = (S.msel + 1) % items.length;
    if (code === 'Enter' || code === 'Space' || code === 'NumpadEnter') act(items[S.msel]);
    return;
  }
  const r = route(code);
  if (r) { e.preventDefault(); if (!e.repeat) { held[code] = r; press(r[0], r[1]); } }
  if (!e.repeat && (code === 'Space' || code === 'Enter')) confirmQ = true;
  if (code === 'Enter') e.preventDefault();
  if (!e.repeat && S.state === 'play' && /^(Digit|Numpad)[1-4]$/.test(code)) qPick = +code.slice(-1) - 1;
});
window.addEventListener('keyup', e => { const r = held[e.code]; if (r) { CTRL[r[0]][r[1]] = false; delete held[e.code]; } });
window.addEventListener('blur', () => { releaseAll(); if (S.state === 'play') S.paused = true; });

document.querySelectorAll('.pad button').forEach(b => {
  const k = b.dataset.k;
  const on = e => { e.preventDefault(); if (modalOpen()) return; audioInit(); if (k === 'jump') confirmQ = true; press(0, k); b.classList.add('on'); };
  const off = e => { e.preventDefault(); CTRL[0][k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => b.addEventListener(t, off));
  b.addEventListener('contextmenu', e => e.preventDefault());
});

const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
cv.addEventListener('pointerdown', e => {
  if (modalOpen()) return;
  audioInit(); cv.focus();
  const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * W / b.width, y = (e.clientY - b.top) * H / b.height;
  if (e.pointerType === 'touch') TOUCH = true;
  if (TOUCH && ['play', 'tut', 'enter'].includes(S.state) && !S.paused && !S.confirm && !(S.state === 'play' && PERIODS[S.pi].quiz)) {
    const tb = touchBtnAt(x, y);
    if (tb) { e.preventDefault(); press(0, tb.k); if (tb.k === 'jump') confirmQ = true; touchHeld[e.pointerId] = tb.k; return; }
  }
  for (let i = UI.length - 1; i >= 0; i--) if (inRect(x, y, UI[i])) { act(UI[i].id); return; }
  if (S.confirm) return;
  if (S.state === 'select') { for (let i = 0; i < 4; i++) if (inRect(x, y, cardRect(i))) { tapCard(i); return; } }
  else if (S.state === 'play') {
    if (S.paused) return;
    const z = PERIODS[S.pi].quiz;
    if (z && !z.res) for (let i = 0; i < z.opts.length; i++) if (inRect(x, y, optRect(i))) qPick = i;
  }
  else if (['story', 'intro', 'clear', 'fail', 'outro', 'opening', 'lvcut', 'closing'].includes(S.state)) confirmQ = true;
});
cv.addEventListener('pointermove', e => {
  const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) * W / b.width, y = (e.clientY - b.top) * H / b.height;
  let h = null; for (let i = UI.length - 1; i >= 0; i--) if (inRect(x, y, UI[i])) { h = UI[i].id; break; }
  S.hover = h; cv.style.cursor = h ? 'pointer' : '';
  const items = menuItems(); if (h && items) { const k = items.indexOf(h); if (k >= 0) S.msel = k; } // hovering highlights like the arrow keys
});
cv.addEventListener('pointerleave', () => { S.hover = null; });

// ---------- HTML pop-ups (How to Play, name entry) ----------
const howEl = document.getElementById('how'), nameEl = document.getElementById('nameDlg'), optsEl = document.getElementById('opts');
const modalOpen = () => !howEl.hidden || !nameEl.hidden || !optsEl.hidden;
function openHow(tab) {
  if (S.state === 'play') S.paused = true;
  releaseAll(); howEl.hidden = false;
  if (tab) selectTab(tab);
  document.getElementById('howClose').focus();
}
function closeHow() { howEl.hidden = true; cv.focus(); }
function closeModals() { if (!howEl.hidden) closeHow(); if (!optsEl.hidden) closeOpts(); if (!nameEl.hidden) skipName(); }
function selectTab(name) {
  howEl.querySelectorAll('[role=tab]').forEach(t => { const on = t.dataset.tab === name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
  howEl.querySelectorAll('[role=tabpanel]').forEach(p => { p.hidden = p.id !== 'tab-' + name; });
}
howEl.querySelectorAll('[role=tab]').forEach(t => {
  t.addEventListener('click', () => selectTab(t.dataset.tab));
  t.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...howEl.querySelectorAll('[role=tab]')], i = tabs.indexOf(t), n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectTab(n.dataset.tab); n.focus();
  });
});
document.getElementById('howClose').addEventListener('click', closeHow);
document.getElementById('howDone').addEventListener('click', closeHow);
howEl.addEventListener('pointerdown', e => { if (e.target === howEl) closeHow(); });

// Options pop-up: volume, accessibility and controls
const $ = id => document.getElementById(id);
function openOpts(tab) { if (S.state === 'play') S.paused = true; releaseAll(); syncOptsUI(); optsEl.hidden = false; if (tab) selectOTab(tab); $('optClose').focus(); }
function closeOpts() { cancelBind(); optsEl.hidden = true; cv.focus(); }
function selectOTab(name) {
  optsEl.querySelectorAll('[role=tab]').forEach(t => { const on = t.dataset.tab === name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
  optsEl.querySelectorAll('[role=tabpanel]').forEach(pn => { pn.hidden = pn.id !== 'otab-' + name; });
}
optsEl.querySelectorAll('[role=tab]').forEach(t => {
  t.addEventListener('click', () => selectOTab(t.dataset.tab));
  t.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...optsEl.querySelectorAll('[role=tab]')], i = tabs.indexOf(t), n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    selectOTab(n.dataset.tab); n.focus();
  });
});
function syncOptsUI() {
  $('vMusic').value = Math.round(OPT.music * 100); $('vMusicOut').textContent = Math.round(OPT.music * 100) + '%';
  $('vSfx').value = Math.round(OPT.sfx * 100); $('vSfxOut').textContent = Math.round(OPT.sfx * 100) + '%';
  $('oMusicOn').checked = MUS.on; $('oSfxOn').checked = !muted;
  $('oContrast').checked = OPT.hc; $('oCalm').checked = OPT.calm; $('oSymbols').checked = OPT.sym; $('oRelax').checked = OPT.relax; $('oAnnounce').checked = OPT.announce;
  $('oSpeed').value = String(OPT.speed);
  renderBinds(); renderData();
}
$('vMusic').addEventListener('input', e => { OPT.music = e.target.value / 100; $('vMusicOut').textContent = e.target.value + '%'; audioInit(); if (AC) musicGain(); saveOpts(); });
$('vSfx').addEventListener('input', e => { OPT.sfx = e.target.value / 100; $('vSfxOut').textContent = e.target.value + '%'; saveOpts(); });
$('vSfx').addEventListener('change', () => { audioInit(); sfx.get(); });
$('oMusicOn').addEventListener('change', e => { if (e.target.checked !== MUS.on) toggleMusic(); });
$('oSfxOn').addEventListener('change', e => { muted = !e.target.checked; });
[['oContrast', 'hc'], ['oCalm', 'calm'], ['oSymbols', 'sym'], ['oRelax', 'relax'], ['oAnnounce', 'announce']].forEach(([id, key]) => $(id).addEventListener('change', e => { OPT[key] = e.target.checked; applyOpts(); saveOpts(); }));
$('oSpeed').addEventListener('change', e => { OPT.speed = clamp(+e.target.value || 1, .5, 1); saveOpts(); });
$('optClose').addEventListener('click', closeOpts); $('optDone').addEventListener('click', closeOpts);
optsEl.addEventListener('pointerdown', e => { if (e.target === optsEl) closeOpts(); });
// key rebinding
const ACTIONS = [['left', 'Move left'], ['right', 'Move right'], ['jump', 'Jump'], ['down', 'Drop through'], ['dash', 'Use power'], ['act', 'Throw at the boss']];
const RESERVED = ['Escape', 'Tab', 'KeyP', 'KeyH', 'KeyM', 'KeyN', 'KeyO', 'KeyF', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4'];
let capturing = null;
function keyLabel(c) {
  const m = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Left Alt', AltRight: 'Right Alt',
    Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Enter: 'Enter', NumpadEnter: 'Num Enter', Backspace: 'Backspace' };
  return m[c] || c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
}
function renderBinds() {
  const tb = $('bindRows'); tb.textContent = '';
  for (const [a, label] of ACTIONS) {
    const tr = document.createElement('tr'), td0 = document.createElement('td'); td0.textContent = label; tr.appendChild(td0);
    for (const pp of ['p1', 'p2']) {
      const td = document.createElement('td'), b = document.createElement('button'), cap = capturing && capturing.p === pp && capturing.a === a;
      b.type = 'button'; b.className = 'keybtn'; b.id = 'bind-' + pp + '-' + a; b.textContent = cap ? 'Press a key…' : keyLabel(BIND[pp][a]);
      b.setAttribute('aria-label', (pp === 'p1' ? 'Player 1 ' : 'Player 2 ') + label + ': ' + keyLabel(BIND[pp][a]) + '. Activate to change.');
      b.addEventListener('click', () => { capturing = { p: pp, a }; $('bindMsg').textContent = 'Press the new key for ' + label + '. Esc cancels.'; renderBinds(); $('bind-' + pp + '-' + a).focus(); });
      td.appendChild(b); tr.appendChild(td);
    }
    tb.appendChild(tr);
  }
}
function cancelBind() { if (capturing) { capturing = null; renderBinds(); } }
function takeBind(code) {
  const { p: pp, a } = capturing; capturing = null;
  if (code === 'Escape') { $('bindMsg').textContent = 'Cancelled.'; renderBinds(); return; }
  if (RESERVED.includes(code)) { $('bindMsg').textContent = keyLabel(code) + ' is used by the game (pause, menus or quiz answers). Pick another key.'; renderBinds(); return; }
  for (const q of ['p1', 'p2']) for (const b of Object.keys(BIND[q])) if (BIND[q][b] === code) BIND[q][b] = BIND[pp][a]; // swap with whatever used it
  BIND[pp][a] = code; saveBinds(); buildKeys();
  $('bindMsg').textContent = 'Saved: ' + keyLabel(code) + '.'; renderBinds(); $('bind-' + pp + '-' + a).focus();
}
$('bindReset').addEventListener('click', () => { BIND = JSON.parse(JSON.stringify(BIND_DEF)); saveBinds(); buildKeys(); $('bindMsg').textContent = 'Controls reset to the defaults.'; renderBinds(); });

const nameForm = document.getElementById('nameForm'), n1 = document.getElementById('n1'), n2 = document.getElementById('n2'), n2wrap = document.getElementById('n2wrap');
function openName() {
  releaseAll();
  let last = [];
  try { last = JSON.parse(localStorage.getItem('lbs-names') || '[]'); } catch (e) { /* storage blocked */ }
  n1.value = last[0] || ''; n2.value = last[1] || '';
  n1.placeholder = nameOf(PL[0]); n2.placeholder = PL[1] ? nameOf(PL[1]) : '';
  n2wrap.hidden = S.mode !== 2;
  document.getElementById('nameScore').textContent = 'Score ' + S.score + ' · GPA ' + S.gpa.toFixed(2) + (S.mode === 2 ? ' · Two-Player' : ' · Story');
  nameEl.hidden = false;
  setTimeout(() => n1.focus(), 30);
}
function cleanName(s, fb) { s = (s || '').replace(/\s+/g, ' ').trim().slice(0, 12); return s || fb; }
nameForm.addEventListener('submit', e => {
  e.preventDefault();
  const a = cleanName(n1.value, nameOf(PL[0])), b = S.mode === 2 ? cleanName(n2.value, nameOf(PL[1])) : null;
  try { localStorage.setItem('lbs-names', JSON.stringify(b ? [a, b] : [a])); } catch (err) { /* storage blocked */ }
  const entry = { name: b ? a + ' & ' + b : a, chars: PL.map(nameOf).join(' & '), diff: S.diff, score: S.score, gpa: S.gpa.toFixed(2), date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
  const list = SCORES[S.mode];
  list.push(entry); list.sort((p, q) => q.score - p.score); list.splice(10);
  saveScores();
  nameEl.hidden = true; cv.focus();
  showScores(S.mode, list.indexOf(entry));
});
function skipName() { nameEl.hidden = true; cv.focus(); showScores(S.mode, -1); }
document.getElementById('nameSkip').addEventListener('click', skipName);

// ---------- high scores (saved in this browser) ----------
let SCORES = { 1: [], 2: [] };
SCORES.b = []; // b = Two-Player Boss practice from Level Select (best score only)
try { const j = JSON.parse(localStorage.getItem('lbs-scores') || '{}'); SCORES = { 1: Array.isArray(j[1]) ? j[1] : [], 2: Array.isArray(j.duo) ? j.duo : [], b: Array.isArray(j.boss) ? j.boss : [] }; } catch (e) { /* storage blocked */ }
function saveScores() { try { localStorage.setItem('lbs-scores', JSON.stringify({ 1: SCORES[1], duo: SCORES[2], boss: SCORES.b })); } catch (e) { /* storage blocked */ } }
const qualifies = (m, s) => s > 0 && (SCORES[m].length < 10 || s > SCORES[m][SCORES[m].length - 1].score);
const bestOf = m => SCORES[m].length ? SCORES[m][0].score : 0;
const board = () => S.plan === 'boss' ? 'b' : S.mode; // which high score list this run counts for
function showScores(tab, hl) { S.state = 'scores'; S.scoreTab = tab; S.hl = hl; S.msel = 0; }

// ---------- stickers (achievements, saved in this browser) ----------
const ACH = [
  { id: 'first', name: 'First Bell', desc: 'Clear your first period.', icon: '1ST', col: '#3a7bd5' },
  { id: 'quiz', name: 'Pop Quiz Pro', desc: 'Finish Homework Hunt without a wrong answer.', icon: '100%', col: '#3a9a4a' },
  { id: 'chem', name: 'Steady Hands', desc: 'Finish Chem Lab without a foam explosion.', icon: 'LAB', col: '#26a69a' },
  { id: 'brown', name: 'Mud Pie', desc: 'Mix red, yellow and blue in the beaker.', icon: 'MIX', col: '#8a5a2e' },
  { id: 'lunch', name: 'Clean Plate', desc: 'Finish Cafeteria Chaos without getting hit by food.', icon: 'YUM', col: '#f28c28', ink: true },
  { id: 'ghost', name: 'Library Ghost', desc: 'Finish Yearbook Sneak with no detention slips.', icon: 'SHH', col: '#8e4ec6' },
  { id: 'dry', name: 'Dry Socks', desc: 'Finish Last Bell without getting hit.', icon: 'DRY', col: '#4fc3f7', ink: true },
  { id: 'boss', name: 'Thesis Defended', desc: 'Defeat Dean Vilchez.', icon: 'WIN', col: '#e0525a' },
  { id: 'flawless', name: 'Untouchable', desc: 'Defeat the boss without losing a heart.', icon: 'PRO', col: '#f2b632', ink: true },
  { id: 'dizzy', name: 'Wall Crasher', desc: 'Hit the boss while he is dizzy.', icon: 'ZAP', col: '#ff8a65', ink: true },
  { id: 'stomp', name: 'Hall Pass Revoked', desc: 'Stomp a hall monitor in the boss fight.', icon: 'BOP', col: '#5c6f94' },
  { id: 'aplus', name: 'Teacher\'s Pet', desc: 'Earn an A+ in any period.', icon: 'A+', col: '#3a7bd5' },
  { id: 'honor', name: 'Honor Roll', desc: 'Finish the day with a GPA of 3.5 or higher.', icon: '4.0', col: '#c43c6b' },
  { id: 'team', name: 'Best Friends', desc: 'Beat Two-Player Mode with a friend.', icon: 'BFF', col: '#e8608a' },
  { id: 'pup', name: 'Good Dog', desc: 'Difficult: finish a period without the dog catching you.', icon: 'PUP', col: '#b5793f' },
  { id: 'hard', name: 'Brave Soul', desc: 'Defeat the boss on Difficult.', icon: 'MAX', col: '#1f2a44' }
];
let ACHV = {};
try { ACHV = JSON.parse(localStorage.getItem('lbs-stickers') || '{}') || {}; } catch (e) { ACHV = {}; }
function unlock(id) {
  if (ACHV[id]) return;
  const a = ACH.find(q => q.id === id); if (!a) return;
  ACHV[id] = Date.now();
  try { localStorage.setItem('lbs-stickers', JSON.stringify(ACHV)); } catch (e) { /* storage blocked */ }
  S.toasts.push({ a, life: 220 }); announce('Sticker unlocked: ' + a.name);
  const of = OUTFITS.find(f => f.need === stickerCount());
  if (of) { S.toasts.push({ a: { name: of.name, icon: 'NEW', col: '#26a69a' }, life: 220, head: 'Outfit unlocked!' }); announce('Outfit unlocked: ' + of.name); }
  tone(1046, .1, 'triangle', .05); tone(1568, .15, 'triangle', .05, 0, .1);
}
const stickerCount = () => ACH.filter(a => ACHV[a.id]).length;

// ---------- audio ----------
let AC = null, muted = false;
function audioInit() {
  if (AC) { if (AC.state === 'suspended' && !document.hidden) AC.resume().catch(() => {}); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; }
}
function tone(f, d, type = 'square', vol = .06, slide = 0, delay = 0) {
  if (!AC || muted || OPT.sfx <= 0) return;
  try {
    const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f + slide), t + d);
    g.gain.setValueAtTime(vol * OPT.sfx, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .02);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  jump: () => tone(420, .12, 'square', .04, 300),
  air: () => tone(620, .12, 'triangle', .05, 400),
  get: () => { tone(880, .08, 'square', .04); tone(1320, .1, 'square', .04, 0, .07); },
  bad: () => tone(200, .25, 'sawtooth', .05, -120),
  dash: () => tone(300, .15, 'sawtooth', .03, 500),
  bell: () => { for (let i = 0; i < 6; i++) tone(i % 2 ? 988 : 784, .12, 'triangle', .06, 0, i * .09); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .16, 'square', .05, 0, i * .1)),
  fail: () => [392, 330, 262].forEach((f, i) => tone(f, .22, 'triangle', .06, 0, i * .16)),
  splash: () => tone(160, .2, 'sine', .08, -80),
  bark: () => { tone(520, .07, 'square', .05, -200); tone(480, .08, 'square', .05, -200, .12); },
  throw: () => tone(700, .1, 'triangle', .05, -300),
  hit: () => { tone(150, .12, 'square', .07, -60); tone(90, .2, 'sawtooth', .05, -30, .05); },
  stomp: () => tone(70, .35, 'sawtooth', .09, -30),
  click: () => tone(660, .05, 'square', .03)
};
// ---------- character voices: short "hup!" and "oof!" reactions ----------
const VOICE = [{ f: 560, w: 'square' }, { f: 300, w: 'sawtooth' }, { f: 660, w: 'triangle' }, { f: 400, w: 'square' }];
function vblip(f0, f1, d, type, vol, t) {
  const o = AC.createOscillator(), lfo = AC.createOscillator(), lg = AC.createGain(), flt = AC.createBiquadFilter(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
  lfo.frequency.value = 28; lg.gain.value = f0 * .05; lfo.connect(lg); lg.connect(o.frequency);
  flt.type = 'lowpass'; flt.frequency.value = 2200; flt.Q.value = 4;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * OPT.sfx, t + .012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(flt); flt.connect(g); g.connect(AC.destination); o.start(t); lfo.start(t); o.stop(t + d + .02); lfo.stop(t + d + .02);
}
function voice(ch, kind, delay = 0) {
  if (!AC || muted || OPT.sfx <= 0) return;
  const v = VOICE[ch] || VOICE[0], t = AC.currentTime + delay;
  try {
    if (kind === 'jump') vblip(v.f * .9, v.f * 1.4, .1, v.w, .03, t);
    else if (kind === 'air') vblip(v.f * 1.1, v.f * 1.8, .1, v.w, .03, t);
    else if (kind === 'hurt') { vblip(v.f * 1.3, v.f * .55, .2, v.w, .05, t); vblip(v.f * .9, v.f * .45, .16, v.w, .03, t + .09); }
    else { vblip(v.f, v.f * 1.5, .12, v.w, .04, t); vblip(v.f * 1.25, v.f * 1.9, .18, v.w, .04, t + .13); } // cheer
  } catch (e) { /* audio is optional */ }
}


// ---------- background music: original chiptune loops, 32 eighth-note steps each ----------
const _ = null;
const SONGS = {
  title: { bpm: 92, lw: 'triangle', lv: .045,
    lead: [65, _, 69, 72, 70, _, 69, 67, 65, _, 67, 69, 67, _, _, _, 65, _, 69, 72, 74, 72, 70, 69, 67, 69, 70, 67, 65, _, _, _],
    bass: [41, _, _, _, 48, _, _, _, 46, _, _, _, 48, _, _, _, 41, _, _, _, 50, _, _, _, 46, _, 48, _, 41, _, _, _] },
  level: { bpm: 132, lw: 'square', lv: .022, drums: true,
    lead: [72, _, 76, 79, 77, 76, 74, _, 72, 74, 76, 77, 79, _, 76, _, 81, 79, 77, 76, 74, _, 72, 74, 76, 74, 72, 71, 72, _, _, _],
    bass: [48, _, 55, _, 48, _, 55, _, 53, _, 60, _, 53, _, 60, _, 45, _, 52, _, 45, _, 52, _, 43, _, 50, _, 48, _, _, _] },
  lab: { bpm: 84, lw: 'sine', lv: .05,
    lead: [62, _, _, 65, _, _, 69, _, 68, _, _, 65, _, _, 62, _, 62, _, _, 65, _, _, 70, _, 69, _, 67, _, 65, _, _, _],
    bass: [38, _, _, _, _, _, _, _, 41, _, _, _, _, _, _, _, 34, _, _, _, _, _, _, _, 33, _, _, _, _, _, _, _] },
  boss: { bpm: 150, lw: 'square', lv: .022, drums: true, snare: true,
    lead: [69, 72, 76, 72, 69, 72, 76, 77, 76, 74, 72, 71, 69, _, 64, _, 69, 72, 76, 79, 77, 76, 74, 72, 71, 72, 74, 71, 69, _, _, _],
    bass: [45, 45, 57, 45, 45, 45, 57, 45, 41, 41, 53, 41, 41, 41, 53, 41, 43, 43, 55, 43, 43, 43, 55, 43, 40, 40, 52, 40, 44, 44, 56, 44] }
};
const MUS = { on: true, cur: null, step: 0, next: 0, g: null, noise: null };
try { MUS.on = localStorage.getItem('lbs-music') !== 'off'; } catch (e) { /* storage blocked */ }
function musicGain() { if (!MUS.g) { MUS.g = AC.createGain(); MUS.g.connect(AC.destination); } MUS.g.gain.value = MUS.on ? OPT.music : 0; return MUS.g; }
function toggleMusic() { MUS.on = !MUS.on; try { localStorage.setItem('lbs-music', MUS.on ? 'on' : 'off'); } catch (e) { /* storage blocked */ } if (AC) musicGain(); }
function mNote(m, t, d, type, vol) {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(MUS.g); o.start(t); o.stop(t + d + 0.02);
}
function mNoise(t, d, vol, hp) {
  if (!MUS.noise) { const len = Math.floor(AC.sampleRate * 0.3), buf = AC.createBuffer(1, len, AC.sampleRate), ch = buf.getChannelData(0); for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1; MUS.noise = buf; }
  const src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = MUS.noise; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(f); f.connect(g); g.connect(MUS.g); src.start(t); src.stop(t + d + .02);
}
function mKick(t) {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + .12);
  g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.0001, t + .15); o.connect(g); g.connect(MUS.g); o.start(t); o.stop(t + .17);
}
function setSong(name) { MUS.cur = name; MUS.step = 0; MUS.next = AC ? AC.currentTime + 0.08 : 0; }
function songFor() { return S.state === 'tut' || S.state === 'outro' || S.state === 'opening' ? 'level' : ['play', 'intro', 'clear', 'fail', 'cut', 'lvcut'].includes(S.state) ? (S.pi === 1 ? 'lab' : S.pi === NP - 1 ? 'boss' : 'level') : 'title'; }
function musicTick() {
  if (!AC || !MUS.cur || AC.state !== 'running') return;
  musicGain();
  if (!MUS.on) { MUS.next = AC.currentTime + 0.05; return; }
  const s = SONGS[MUS.cur], b = PERIODS[NP - 1].b, boost = MUS.cur === 'boss' && b && b.p2 ? 1.12 : 1;
  const spb = 60 / (s.bpm * boost) / 2;
  if (MUS.next < AC.currentTime - 0.25) MUS.next = AC.currentTime + 0.05; // catch up after a stall
  while (MUS.next < AC.currentTime + 0.2) {
    const i = MUS.step, t = MUS.next, L = s.lead[i], B = s.bass[i];
    try {
      if (L != null) mNote(L, t, spb * 1.6, s.lw, s.lv);
      if (B != null) mNote(B, t, spb * 1.8, 'triangle', 0.07);
      if (s.drums) { if (i % 8 === 0) mKick(t); if (i % 2 === 1) mNoise(t, 0.04, 0.018, 7000); if (s.snare && i % 8 === 4) mNoise(t, 0.12, 0.05, 1800); }
    } catch (e) { /* audio is optional */ }
    MUS.next += spb; MUS.step = (i + 1) % s.lead.length;
  }
}
setInterval(musicTick, 50);
document.addEventListener('visibilitychange', () => { if (!AC) return; if (document.hidden) AC.suspend().catch(() => {}); else AC.resume().catch(() => {}); });

// ---------- text helpers: everything is fitted to its box ----------
function text(s, x, y, size, font, color, align = 'left', base = 'alphabetic') { ctx.font = size + 'px ' + font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y); }
function fitText(s, x, y, maxW, size, font, color, align = 'left', base = 'alphabetic', min = 10) {
  s = String(s); ctx.font = size + 'px ' + font;
  while (size > min && ctx.measureText(s).width > maxW) { size--; ctx.font = size + 'px ' + font; }
  if (ctx.measureText(s).width > maxW) { while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1); s += '…'; }
  text(s, x, y, size, font, color, align, base); return ctx.measureText(s).width;
}
function splitLines(s, maxW) { const out = []; let line = ''; for (const w of s.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } out.push(line); return out; }
// Wraps one or more paragraphs into a box, shrinking the font until they fit.
function paraFit(paras, x, y, maxW, maxH, size, font, color, align = 'left', gap = 0.45, min = 12) {
  if (!Array.isArray(paras)) paras = [paras];
  let sz = size, blocks;
  for (;;) {
    ctx.font = sz + 'px ' + font; blocks = paras.map(p => splitLines(p, maxW));
    const hgt = blocks.reduce((a, b) => a + b.length, 0) * sz * 1.22 + (blocks.length - 1) * sz * gap;
    if (hgt <= maxH || sz <= min) break; sz--;
  }
  let yy = y + sz;
  for (const b of blocks) { for (const l of b) { text(l, x, yy, sz, font, color, align); yy += sz * 1.22; } yy += sz * gap; }
  return yy;
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r, stroke) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill(); if (stroke) ctx.stroke(); }
function circ(x, y, r, stroke) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); if (stroke) ctx.stroke(); }

function drawKid(x, y, o) {
  const f = o.face || 1, s = o.scale || 1, t = o.t || 0;
  ctx.save(); ctx.translate(x, y); ctx.scale(f * s, s);
  ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const run = o.moving && !o.air && !o.sit, sw = run ? Math.sin(t * 0.4) * 5 : 0, bob = run ? Math.abs(Math.sin(t * 0.4)) * 1.5 : 0;
  if (o.board) { ctx.fillStyle = '#f28c28'; rr(-16, -3, 32, 5, 2, true); ctx.fillStyle = INK; circ(-10, 4, 3); circ(10, 4, 3); }
  if (o.cape) {
    ctx.fillStyle = o.cape; ctx.beginPath();
    if (o.glide) { ctx.moveTo(-3, -29); ctx.lineTo(-34, -20); ctx.lineTo(-26, -8); ctx.lineTo(-4, -14); }
    else { ctx.moveTo(-5, -29); ctx.lineTo(-14, -7); ctx.lineTo(-2, -10); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if (o.style === 'pony') { ctx.fillStyle = o.hair; ctx.beginPath(); ctx.ellipse(-11, -38 - bob + Math.sin(t * .3) * 1.5, 6, 3.5, -0.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = o.pack; rr(-15, -30 - bob, 8, 15, 3, true);
  ctx.fillStyle = o.pants;
  if (o.sit) { rr(-7, -12, 18, 7, 3, true); ctx.fillStyle = INK; rr(8, -9, 6, 5, 2); }
  else if (o.air) { rr(-7, -15, 6, 10, 2, true); rr(1, -16, 6, 10, 2, true); }
  else { rr(-7 + sw, -13, 6, 13, 2, true); rr(1 - sw, -13, 6, 13, 2, true); ctx.fillStyle = INK; rr(-8 + sw, -3, 8, 4, 2); rr(0 - sw, -3, 8, 4, 2); }
  ctx.fillStyle = o.shirt; rr(-9, -29 - bob, 18, 18, 5, true);
  ctx.strokeStyle = o.skin; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(2, -25 - bob);
  if (o.wave) ctx.lineTo(9, -37 + Math.sin(t * .3) * 3); else if (o.air) ctx.lineTo(8, -33); else if (o.sit) ctx.lineTo(9, -17); else ctx.lineTo(2 - sw * .8, -15 - bob);
  ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = INK;
  const hy = -38 - bob;
  if (o.style === 'long') { ctx.fillStyle = o.hair; rr(-10, hy - 6, 9, 17, 4); }
  ctx.fillStyle = o.skin; circ(0, hy, 9, true);
  ctx.fillStyle = o.hair; ctx.beginPath(); ctx.arc(0, hy, 9.6, Math.PI * 1.02, Math.PI * 1.98); ctx.lineTo(9, hy - 3); ctx.quadraticCurveTo(0, hy - 5, -9, hy - 1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = INK; circ(4.5, hy, 1.5);
  ctx.beginPath(); if (o.hurt) { ctx.moveTo(3, hy + 5); ctx.lineTo(8, hy + 4); } else ctx.arc(5, hy + 3, 2.6, 0.2, Math.PI * .9); ctx.stroke();
  const a = o.acc;
  if (a === 'headband') { ctx.fillStyle = '#fff'; rr(-9, hy - 5, 19, 3.5, 1.5); ctx.fillStyle = '#e4473f'; rr(-9, hy - 4.2, 19, 1.4, 0.7); }
  if (a === 'glasses') { ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(5, hy, 3.3, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(1.6, hy); ctx.lineTo(-4, hy - 1); ctx.stroke(); ctx.lineWidth = 2; }
  if (a === 'beret') { ctx.fillStyle = o.cape || '#d6334b'; ctx.beginPath(); ctx.ellipse(-1, hy - 8, 11, 4.5, -0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (a === 'beanie') { ctx.fillStyle = '#f28c28'; ctx.beginPath(); ctx.arc(0, hy - 2, 9.8, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; circ(0, hy - 12, 3, true); rr(-10, hy - 4, 20, 3.5, 1.5); }
  if (o.goggles) { ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, hy - 6); ctx.lineTo(9, hy - 6); ctx.stroke(); ctx.fillStyle = '#9fe3ff'; circ(0, hy - 6, 3.4, true); circ(7, hy - 6, 3.4, true); }
  if (o.cap) { ctx.fillStyle = INK; rr(-8, hy - 13, 16, 6, 2); ctx.beginPath(); ctx.moveTo(-15, hy - 12); ctx.lineTo(0, hy - 18); ctx.lineTo(15, hy - 12); ctx.lineTo(0, hy - 7); ctx.closePath(); ctx.fill(); ctx.strokeStyle = PENCIL; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, hy - 13); ctx.lineTo(11, hy - 6); ctx.stroke(); }
  if (o.shine && !OPT.calm) { ctx.globalAlpha = .5 + .5 * Math.sin(t * .2); text('✦', -13, -30, 11, FH, PENCIL, 'center'); ctx.globalAlpha = 1; }
  if (o.chef) { ctx.fillStyle = '#fff'; rr(-8, hy - 16, 16, 9, 2, true); circ(-5, hy - 18, 5, true); circ(0, hy - 21, 6, true); circ(5, hy - 18, 5, true); }
  if (o.shades) { ctx.fillStyle = INK; rr(1, hy - 3, 9, 4, 1.5); ctx.fillRect(-4, hy - 2, 6, 1.5); }
  ctx.restore();
}

function drawAdult(x, y, face, t, walking, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(face * (o.scale || 1), o.scale || 1); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const sw = walking ? Math.sin(t * .18) * 5 : 0;
  ctx.fillStyle = '#2d2d3a'; rr(-8 + sw, -22, 7, 22, 2, true); rr(1 - sw, -22, 7, 22, 2, true);
  ctx.fillStyle = o.suit || '#55607a'; rr(-12, -56, 24, 36, 6, true);
  ctx.fillStyle = o.tie || '#e4473f'; ctx.beginPath(); ctx.moveTo(0, -54); ctx.lineTo(3, -40); ctx.lineTo(0, -34); ctx.lineTo(-3, -40); ctx.closePath(); ctx.fill();
  if (o.longHair && o.hair) { ctx.fillStyle = o.hair; rr(-14, -72, 13, 26, 5); }
  ctx.fillStyle = o.angry ? '#f2a08a' : (o.skin || '#f0c8a0'); circ(0, -66, 11, true);
  if (o.hair) { ctx.fillStyle = o.hair; ctx.beginPath(); ctx.arc(0, -67, 11.6, Math.PI * 1.02, Math.PI * 1.98); ctx.lineTo(10, -70); ctx.quadraticCurveTo(0, -73, -11, -63); ctx.closePath(); ctx.fill(); }
  else { ctx.fillStyle = '#9aa0a6'; ctx.beginPath(); ctx.arc(-6, -68, 6, Math.PI * .5, Math.PI * 1.4); ctx.fill(); }
  ctx.fillStyle = INK; circ(5, -68, 1.5);
  if (o.noStache) { ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(5, -63, 3, .2, Math.PI * .9); ctx.stroke(); } else { ctx.fillStyle = '#6b4a2f'; rr(2, -62, 10, 3, 1.5); }
  if (o.brows) { ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(1, -74); ctx.lineTo(9, -71); ctx.stroke(); }
  ctx.strokeStyle = o.suit || '#55607a'; ctx.lineWidth = 5; ctx.beginPath();
  if (o.armUp) { ctx.moveTo(4, -52); ctx.lineTo(10, -78); } else { ctx.moveTo(4, -50); ctx.lineTo(16, -44); }
  ctx.stroke();
  if (o.armUp) { ctx.fillStyle = '#f6a5c0'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(4, -90, 14, 10, 2, true); }
  else if (o.prop === 'book') { ctx.fillStyle = '#e4473f'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(12, -52, 12, 16, 2, true); }
  else if (o.prop !== 'none') { ctx.fillStyle = '#333'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(14, -48, 12, 7, 2, true); }
  ctx.restore();
}

function drawPlatform(p) {
  if (p.gone) return;
  ctx.save(); if (p.cr > 0 && p.cr < 40) ctx.translate(Math.sin(S.tick * 1.7) * 1.6, 0);
  ctx.lineWidth = 2; ctx.strokeStyle = INK;
  if (p.k === 'floor') {
    for (let x = 0; x < W; x += 40) {
      const odd = (x / 40) % 2;
      ctx.fillStyle = FLOORC[odd ? 0 : 1]; ctx.fillRect(x, FLOOR, 40, 20);
      ctx.fillStyle = FLOORC[odd ? 1 : 0]; ctx.fillRect(x, FLOOR + 20, 40, 20);
    }
    ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.lineTo(W, FLOOR); ctx.stroke();
  } else if (p.k === 'desk') {
    ctx.fillStyle = '#8a5a2e';
    const ly = p.y + PT, lh = FLOOR - ly;
    rr(p.x + 10, ly, 6, lh, 2, true); rr(p.x + p.w - 16, ly, 6, lh, 2, true);
    ctx.fillStyle = '#9fa7b5'; rr(p.x + 18, ly + 2, p.w - 36, 18, 3, true);
    ctx.fillStyle = '#c88a4e'; rr(p.x, p.y, p.w, PT, 4, true);
    ctx.strokeStyle = 'rgba(31,42,68,.25)'; ctx.beginPath(); ctx.moveTo(p.x + 8, p.y + 5); ctx.lineTo(p.x + p.w - 8, p.y + 5); ctx.stroke();
  } else {
    ctx.fillStyle = '#7d8aa3';
    ctx.beginPath(); ctx.moveTo(p.x + 10, p.y + PT); ctx.lineTo(p.x + 10, p.y + PT + 12); ctx.lineTo(p.x + 22, p.y + PT); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p.x + p.w - 10, p.y + PT); ctx.lineTo(p.x + p.w - 10, p.y + PT + 12); ctx.lineTo(p.x + p.w - 22, p.y + PT); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = p.k === 'top' ? '#5c6f94' : '#a7774a'; rr(p.x, p.y, p.w, PT, 3, true);
    const cols = ['#e4473f', '#3a7bd5', '#f2b632', '#7ac35b', '#8e4ec6'];
    let bx = p.x + 28, i = Math.floor(p.x / 7);
    while (bx < p.x + p.w - 40) {
      const bw = 6 + (i % 3) * 2, bh = 10 + (i % 4) * 2;
      ctx.fillStyle = cols[i % 5]; ctx.fillRect(bx, p.y + PT, bw, bh); ctx.strokeRect(bx, p.y + PT, bw, bh);
      bx += bw + 2; i++; if (bx > p.x + 60 && p.w < 130) break;
    }
  }
  ctx.restore();
}

// ---------- level backgrounds ----------
let FLOORC = ['#d6dbe6', '#e9ecf3'];
function bgComp() {
  ctx.save();
  ctx.strokeStyle = 'rgba(58,123,213,.13)'; ctx.lineWidth = 3;
  for (let i = 0; i < 9; i++) { const y = 70 + i * 48, k = 120 + (i * 37) % 200; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(k, y); ctx.lineTo(k + 40, y + 24); ctx.lineTo(W, y + 24); ctx.stroke(); ctx.fillStyle = 'rgba(58,123,213,.2)'; circ(k + 40, y + 24, 5); }
  ctx.globalAlpha = .16;
  for (let c = 0; c < 18; c++) { const x = 30 + c * 53, sp = .4 + (c % 5) * .15; for (let r = 0; r < 6; r++) { const y = (S.tick * (OPT.calm ? 0 : sp) + r * 86 + c * 37) % 520; text(((c * 7 + r * 3 + Math.floor(S.tick / 40)) % 2) ? '1' : '0', x, y, 16, 'monospace', BLUE, 'center'); } }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#9fb0c8'; ctx.lineWidth = 4; rr(130, 78, 300, 110, 6, true);
  ['for (p = 0; p < 8; p++)', '  findPage(p);', 'if (late) panic();'].forEach((l, i) => text(l, 146, 108 + i * 26, 16, 'monospace', i === 2 ? 'rgba(224,82,90,.6)' : 'rgba(31,42,68,.5)'));
  for (let i = 0; i < 4; i++) { const x = 520 + i * 70; ctx.fillStyle = '#3b4f73'; ctx.strokeStyle = 'rgba(31,42,68,.5)'; ctx.lineWidth = 2; rr(x, 196, 56, 38, 4, true); ctx.fillStyle = (S.tick + i * 20) % 90 < 45 ? 'rgba(122,195,91,.7)' : 'rgba(79,195,247,.7)'; ctx.fillRect(x + 6, 202, 44, 26); ctx.fillStyle = 'rgba(31,42,68,.4)'; ctx.fillRect(x + 25, 234, 6, 8); }
  ctx.restore();
}
function bgSci() {
  ctx.save(); ctx.strokeStyle = 'rgba(38,166,154,.13)'; ctx.lineWidth = 1;
  for (let y = 0, r = 0; y < FLOOR; y += 22, r++) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); for (let x = (r % 2) * 22; x < W; x += 44) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 22); ctx.stroke(); } }
  ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(31,42,68,.35)'; ctx.lineWidth = 3; rr(110, 76, 250, 120, 6, true);
  const cols = ['#e4473f', '#f2b632', '#7ac35b', '#3a7bd5', '#8e4ec6'];
  ctx.globalAlpha = .45; for (let r = 0; r < 5; r++) for (let c = 0; c < 12; c++) { if (r < 2 && c > 1 && c < 10) continue; ctx.fillStyle = cols[(r + c) % 5]; ctx.fillRect(122 + c * 19, 92 + r * 19, 16, 16); } ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(58,123,213,.4)'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(560, 140); ctx.rotate(i * Math.PI / 3 + (OPT.calm ? 0 : S.tick * .01)); ctx.beginPath(); ctx.ellipse(0, 0, 44, 15, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  ctx.fillStyle = 'rgba(224,82,90,.55)'; circ(560, 140, 7);
  ctx.fillStyle = 'rgba(138,90,46,.35)'; ctx.fillRect(640, 222, 180, 8);
  ctx.globalAlpha = .45; for (let i = 0; i < 6; i++) { ctx.fillStyle = cols[i % 5]; rr(650 + i * 28, 194 + (i % 2) * 6, 16, 28 - (i % 2) * 6, 4); } ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(242,182,50,.7)'; ctx.beginPath(); ctx.moveTo(420, 300); ctx.lineTo(450, 250); ctx.lineTo(480, 300); ctx.closePath(); ctx.fill(); text('!', 450, 295, 30, FD, 'rgba(31,42,68,.55)', 'center');
  ctx.restore();
}
function bgCaf() {
  ctx.save();
  for (let x = 0, i = 0; x < W; x += 30, i++) for (let y = 380, j = 0; y < FLOOR; y += 30, j++) { ctx.fillStyle = (i + j) % 2 ? 'rgba(224,82,90,.2)' : 'rgba(255,255,255,.5)'; ctx.fillRect(x, y, 30, 30); }
  ctx.fillStyle = 'rgba(224,82,90,.4)'; ctx.fillRect(0, 374, W, 6);
  ctx.fillStyle = '#2f5d50'; ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 6; rr(120, 116, 240, 128, 6, true);
  text("TODAY'S MENU", 240, 144, 18, FD, 'rgba(255,255,255,.85)', 'center');
  ['Mystery Meatloaf', 'Chicken legs', 'Cupcakes', 'Food fight: 1 PM'].forEach((l, i) => text(l, 240, 170 + i * 20, 16, FH, i === 3 ? 'rgba(242,182,50,.9)' : 'rgba(255,255,255,.75)', 'center'));
  for (let i = 0; i < 2; i++) {
    const x = 520 + i * 150; ctx.fillStyle = '#bfe3f7'; ctx.strokeStyle = 'rgba(138,90,46,.6)'; ctx.lineWidth = 5; rr(x, 84, 120, 110, 6, true);
    ctx.save(); ctx.beginPath(); ctx.rect(x, 84, 120, 110); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,.9)'; const cx = x + ((S.tick * (OPT.calm ? 0 : .2) + i * 60) % 160) - 20; circ(cx, 120, 14); circ(cx + 14, 114, 16); circ(cx + 30, 122, 12); ctx.restore();
    ctx.beginPath(); ctx.moveTo(x + 60, 84); ctx.lineTo(x + 60, 194); ctx.moveTo(x, 139); ctx.lineTo(x + 120, 139); ctx.stroke();
  }
  for (const x of [80, 470, 820]) { ctx.strokeStyle = 'rgba(31,42,68,.4)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 60); ctx.stroke(); ctx.fillStyle = 'rgba(224,82,90,.6)'; ctx.beginPath(); ctx.moveTo(x - 18, 76); ctx.lineTo(x, 58); ctx.lineTo(x + 18, 76); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,230,140,.7)'; circ(x, 78, 5); }
  ctx.restore();
}
function bgLib() {
  ctx.save();
  ctx.strokeStyle = 'rgba(138,90,46,.15)'; ctx.lineWidth = 2; for (let x = 0; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, FLOOR); ctx.stroke(); }
  const cols = ['#e4473f', '#3a7bd5', '#f2b632', '#7ac35b', '#8e4ec6', '#26a69a'];
  for (const bx of [90, 600]) {
    ctx.fillStyle = 'rgba(122,79,39,.25)'; ctx.fillRect(bx, 70, 230, 430);
    for (let r = 0; r < 6; r++) { const y = 80 + r * 70; ctx.fillStyle = 'rgba(122,79,39,.35)'; ctx.fillRect(bx, y + 56, 230, 6); let x = bx + 8, i = r * 3 + bx; ctx.globalAlpha = .3; while (x < bx + 218) { const w = 8 + (i % 4) * 3, h = 34 + (i % 5) * 4; ctx.fillStyle = cols[i % 6]; ctx.fillRect(x, y + 56 - h, w, h); x += w + 2; i++; } ctx.globalAlpha = 1; }
  }
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.strokeStyle = 'rgba(31,42,68,.35)'; ctx.lineWidth = 2; rr(380, 84, 180, 40, 8, true); text('QUIET PLEASE', 470, 111, 18, FD, 'rgba(142,78,198,.8)', 'center');
  ctx.fillStyle = '#2b3a5a'; ctx.strokeStyle = 'rgba(122,79,39,.6)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(400, 270); ctx.lineTo(400, 200); ctx.arc(470, 200, 70, Math.PI, 0); ctx.lineTo(540, 270); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff6c8'; circ(500, 190, 16); ctx.fillStyle = '#2b3a5a'; circ(507, 185, 14);
  ctx.fillStyle = 'rgba(255,255,255,.85)'; for (const [sx, sy] of [[430, 220], [455, 168], [520, 240], [440, 255]]) circ(sx, sy, 1.6);
  ctx.restore();
}
function bgHall() {
  ctx.save();
  for (let x = 0, i = 0; x < W; x += 46, i++) {
    ctx.fillStyle = i % 2 ? 'rgba(58,123,213,.32)' : 'rgba(58,123,213,.25)'; ctx.fillRect(x, 250, 44, 250); ctx.strokeStyle = 'rgba(31,42,68,.18)'; ctx.lineWidth = 2; ctx.strokeRect(x, 250, 44, 250);
    ctx.fillStyle = 'rgba(31,42,68,.18)'; for (let v = 0; v < 3; v++) ctx.fillRect(x + 12, 266 + v * 6, 20, 2); ctx.fillStyle = 'rgba(31,42,68,.3)'; ctx.fillRect(x + 34, 360, 4, 14);
  }
  ctx.fillStyle = '#d9a35a'; ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 5; rr(130, 82, 230, 120, 6, true);
  [['#fff', 146, 96, -.08], ['#ffe66d', 210, 104, .06], ['#bfe3f7', 280, 94, -.04], ['#f6a5c0', 170, 146, .05], ['#fff', 250, 150, -.06]].forEach(([c, x, y, r]) => { ctx.save(); ctx.translate(x + 25, y + 20); ctx.rotate(r); ctx.fillStyle = c; ctx.fillRect(-25, -20, 50, 40); ctx.fillStyle = MARGIN; circ(0, -16, 3); ctx.restore(); });
  ctx.fillStyle = '#3a9a4a'; ctx.strokeStyle = 'rgba(31,42,68,.4)'; ctx.lineWidth = 2; rr(600, 92, 110, 36, 6, true); text('EXIT →', 655, 117, 18, FD, '#fff', 'center');
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.strokeStyle = 'rgba(138,90,46,.5)'; ctx.lineWidth = 4; rr(740, 150, 120, 90, 4, true);
  for (let i = 0; i < 3; i++) { ctx.fillStyle = 'rgba(242,182,50,.8)'; ctx.beginPath(); ctx.moveTo(756 + i * 36, 176); ctx.lineTo(776 + i * 36, 176); ctx.lineTo(772 + i * 36, 196); ctx.lineTo(760 + i * 36, 196); ctx.closePath(); ctx.fill(); ctx.fillRect(762 + i * 36, 196, 8, 14); }
  ctx.restore();
}
function bgDean() {
  ctx.save();
  ctx.fillStyle = 'rgba(122,30,40,.3)'; ctx.fillRect(0, 360, W, 140); ctx.fillStyle = 'rgba(122,30,40,.5)'; ctx.fillRect(0, 354, W, 8);
  const flash = !OPT.calm && S.tick % 420 < 8;
  ctx.fillStyle = flash ? '#e8eefc' : '#4a5670'; ctx.strokeStyle = '#5a3a2a'; ctx.lineWidth = 6; rr(560, 80, 230, 150, 6, true);
  if (!flash && !OPT.calm) { ctx.fillStyle = 'rgba(200,210,230,.3)'; for (let i = 0; i < 30; i++) ctx.fillRect(565 + ((i * 53 + S.tick * 3) % 220), 85 + ((i * 37 + S.tick * 6) % 140), 1.5, 8); }
  ctx.beginPath(); ctx.moveTo(675, 80); ctx.lineTo(675, 230); ctx.moveTo(560, 155); ctx.lineTo(790, 155); ctx.stroke();
  for (let i = 0; i < 3; i++) { const x = 110 + i * 110; ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 5; rr(x, 90, 80, 60, 3, true); ctx.fillStyle = 'rgba(224,82,90,.6)'; circ(x + 60, 134, 7); ctx.fillStyle = 'rgba(31,42,68,.3)'; ctx.fillRect(x + 12, 104, 56, 3); ctx.fillRect(x + 12, 114, 40, 3); }
  ctx.fillStyle = 'rgba(184,50,58,.75)'; ctx.fillRect(150, 190, 300, 34); text('THESIS DEFENSE', 300, 214, 20, FD, '#fff', 'center');
  for (let i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? 'rgba(242,182,50,.75)' : 'rgba(184,50,58,.75)'; ctx.beginPath(); ctx.moveTo(150 + i * 43, 230); ctx.lineTo(171 + i * 43, 230); ctx.lineTo(160 + i * 43, 250); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
const THEMES = [
  { wall: '#e4ecf7', floor: ['#cdd6e4', '#e2e8f1'], paint: bgComp },
  { wall: '#e3f1ea', floor: ['#cfe3d8', '#e6f1eb'], paint: bgSci },
  { wall: '#fff0db', floor: ['#f0c99f', '#fbe2c2'], paint: bgCaf },
  { wall: '#f1e4d2', floor: ['#c9a27a', '#d9b48c'], paint: bgLib },
  { wall: '#e7edf5', floor: ['#d6dbe6', '#e9ecf3'], paint: bgHall },
  { wall: '#f0e2e2', floor: ['#b98a8a', '#cfa1a1'], paint: bgDean }
];
const levelBg = () => !OPT.hc && S.pi >= 0 && S.pi < THEMES.length && ['play', 'intro', 'enter', 'lvcut', 'clear', 'fail', 'cut', 'outro', 'report', 'closing', 'opening'].includes(S.state);
function drawBackground() {
  const th = levelBg() ? THEMES[S.pi] : null;
  FLOORC = th ? th.floor : ['#d6dbe6', '#e9ecf3'];
  if (th) { ctx.fillStyle = th.wall; ctx.fillRect(0, 0, W, H); th.paint(); }
  else {
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    if (!OPT.hc) { // high contrast drops the notebook lines and doodles
      ctx.strokeStyle = RULE; ctx.lineWidth = 1; ctx.beginPath();
      for (let y = 24; y < FLOOR; y += 24) { ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); }
      ctx.stroke();
      ctx.strokeStyle = MARGIN; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(64, 0); ctx.lineTo(64, FLOOR); ctx.stroke();
      ctx.fillStyle = '#dfe6f1'; for (const y of [90, 250, 410]) circ(22, y, 7);
      ctx.globalAlpha = .32;
      text('E = mc²', 250, 96, 22, FH, BLUE); text('a² + b² = c²', 590, 380, 20, FH, BLUE);
      text('★', 860, 300, 26, FH, PENCIL); text('☺', 200, 200, 24, FH, MARGIN); text('x = 7?', 700, 198, 20, FH, BLUE);
      ctx.globalAlpha = 1;
    }
  }
  // wall clock: the red hand shows time used this period
  const cx = 884, cy = 104, R = 32; // bigger wall clock
  ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 4; circ(cx, cy, R, true);
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, r0 = i % 3 ? R - 6 : R - 10; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * (R - 3), cy + Math.sin(a) * (R - 3)); ctx.stroke(); }
  const frac = S.total ? S.time / S.total : 1, a = -Math.PI / 2 + (1 - frac) * Math.PI * 2;
  ctx.strokeStyle = S.freeze > 0 ? BLUE : MARGIN; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8)); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 15); ctx.stroke(); ctx.fillStyle = INK; circ(cx, cy, 3.5);
}

function drawHeart(x, y, s, full) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.beginPath(); ctx.moveTo(0, 4); ctx.bezierCurveTo(-8, -3, -5, -10, 0, -5); ctx.bezierCurveTo(5, -10, 8, -3, 0, 4); ctx.closePath(); ctx.fillStyle = full ? MARGIN : '#d5dbe6'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke(); ctx.restore(); }
function drawPage(x, y, r) { ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.fillRect(-9, -12, 18, 24); ctx.strokeRect(-9, -12, 18, 24); ctx.strokeStyle = RULE; ctx.beginPath(); for (let i = -6; i <= 8; i += 4) { ctx.moveTo(-6, i); ctx.lineTo(6, i); } ctx.stroke(); ctx.strokeStyle = MARGIN; ctx.beginPath(); ctx.moveTo(-5, -12); ctx.lineTo(-5, 12); ctx.stroke(); ctx.restore(); }
const CHEM = { red: '#e4473f', blue: '#3a7bd5', yellow: '#f2c230' };
// Paint-style (red-yellow-blue) mixing, interpolated across the RYB colour cube (Gossett & Chen).
const RYB_CORNERS = [[1, 1, 1], [1, 0, 0], [1, 1, 0], [1, .5, 0], [.163, .373, .6], [.5, 0, .5], [0, .66, .2], [.2, .094, 0]];
function mixRGB(m) {
  const mx = Math.max(m.red, m.yellow, m.blue);
  if (!mx) return [207, 230, 247];
  const r = m.red / mx, y = m.yellow / mx, b = m.blue / mx, out = [0, 0, 0];
  for (let i = 0; i < 8; i++) {
    const w = (i & 1 ? r : 1 - r) * (i & 2 ? y : 1 - y) * (i & 4 ? b : 1 - b);
    for (let k = 0; k < 3; k++) out[k] += w * RYB_CORNERS[i][k];
  }
  return out.map(v => Math.round(v * 255));
}
const cap = s => s[0].toUpperCase() + s.slice(1);
function mixName(m) {
  const k = ['red', 'yellow', 'blue'].filter(c => m[c] > 0);
  if (!k.length) return 'Water';
  if (k.length === 1) return cap(k[0]);
  if (k.length === 3) return 'Brown';
  const [a, b] = k, base = { 'red,yellow': 'Orange', 'red,blue': 'Purple', 'yellow,blue': 'Green' }[a + ',' + b];
  const dom = m[a] >= 2 * m[b] ? a : m[b] >= 2 * m[a] ? b : null;
  return dom ? cap(dom) + '-' + (base === 'Purple' ? 'violet' : base.toLowerCase()) : base;
}
const rgbStr = a => 'rgb(' + a.join(',') + ')';
function drawFlask(x, y, col) { ctx.save(); ctx.translate(x, y); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.fillStyle = CHEM[col]; ctx.beginPath(); ctx.moveTo(-4, -14); ctx.lineTo(-4, -5); ctx.lineTo(-11, 9); ctx.quadraticCurveTo(0, 13, 11, 9); ctx.lineTo(4, -5); ctx.lineTo(4, -14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.55)'; circ(-3, 5, 2); ctx.fillStyle = '#ccc'; rr(-5, -17, 10, 4, 1.5, true); if (OPT.sym) text(col[0].toUpperCase(), 0, 9, 10, FD, col === 'yellow' ? INK : '#fff', 'center'); ctx.restore(); }
function drawMilk(x, y) { ctx.save(); ctx.translate(x, y); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-8, -6); ctx.lineTo(0, -14); ctx.lineTo(8, -6); ctx.lineTo(8, 12); ctx.lineTo(-8, 12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#7b4a2a'; ctx.fillRect(-7, 0, 14, 8); text('M', 0, 7, 9, FD, '#fff', 'center'); ctx.restore(); }
function drawChicken(x, y) { ctx.save(); ctx.translate(x, y); ctx.rotate(-.5); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.fillStyle = '#fff'; rr(-2.5, 4, 5, 11, 2, true); circ(-3.5, 16, 3, true); circ(3.5, 16, 3, true); ctx.fillStyle = '#c8742e'; ctx.beginPath(); ctx.ellipse(0, -4, 10, 12, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-3, -8, 3, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
function drawCupcake(x, y) { ctx.save(); ctx.translate(x, y); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.fillStyle = BLUE; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.lineTo(6, 13); ctx.lineTo(-6, 13); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(-3, 2); ctx.lineTo(-2, 12); ctx.moveTo(3, 2); ctx.lineTo(2, 12); ctx.stroke(); ctx.strokeStyle = INK; ctx.fillStyle = '#f6a5c0'; ctx.beginPath(); ctx.ellipse(0, -2, 11, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); circ(0, -9, 6, true); ctx.fillStyle = MARGIN; circ(0, -16, 2.8, true); ctx.restore(); }
function drawFood(k, x, y) { if (k === 'milk') drawMilk(x, y); else if (k === 'chicken') drawChicken(x, y); else drawCupcake(x, y); }
function drawPlane(x, y, dir) { ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-14, -8); ctx.lineTo(-8, 0); ctx.lineTo(-14, 7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, 0); ctx.stroke(); ctx.restore(); }
function drawAmmo(k, x, y, s = 1, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.strokeStyle = INK; ctx.lineWidth = 2;
  if (k === 'book') { ctx.fillStyle = '#e4473f'; rr(-11, -8, 22, 16, 2, true); ctx.fillStyle = '#fff'; ctx.fillRect(-8, 4, 18, 3); ctx.strokeRect(-8, 4, 18, 3); }
  else if (k === 'eraser') { ctx.fillStyle = '#e88aa0'; rr(-10, -6, 20, 12, 3, true); ctx.fillStyle = BLUE; ctx.fillRect(-2, -6, 8, 12); ctx.strokeRect(-2, -6, 8, 12); }
  else { ctx.fillStyle = '#e4473f'; circ(0, 1, 9, true); ctx.strokeStyle = '#6b4a2f'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(1, -12); ctx.stroke(); ctx.fillStyle = '#5cb85c'; ctx.beginPath(); ctx.ellipse(5, -10, 4, 2, -.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
function drawCookie(x, y) { ctx.save(); ctx.translate(x, y); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.fillStyle = '#d9a35a'; circ(0, 0, 11, true); ctx.fillStyle = '#5a3418'; for (const [a, b] of [[-4, -3], [3, -5], [4, 3], [-3, 4], [0, 0]]) circ(a, b, 1.8); drawHeart(0, -18, .9, true); ctx.restore(); }

// ---------- state ----------
const S = {
  state: 'title', mode: 1, plan: 'story', levelPick: 0, hover: null, diff: 'normal', msel: 0, maxH: 3, revives: 0, cutT: 0, cutDone: false, seen: {}, entered: {}, outfit: [0, 0], cur: [0, 1], lock: [false, false], startT: 0, stT: 0, sp: 0, confirm: false,
  tick: 0, mt: 0, paused: false, hearts: 3, score: 0, pi: 0, time: 0, total: 0,
  attempts: [0, 0, 0, 0, 0, 0], grades: [], catches: 0, reason: '', shake: 0, banner: null, bonus: 0, gpa: 0,
  scoreTab: 1, hl: -1, toasts: [], ps: { hits: 0, dog: 0, wrong: 0, foam: 0, food: 0, lost: 0 }
};
function setState(s) { S.state = s; S.stT = 0; S.msel = 0; }

let PL = []; // active players
function makePlayer(id, ch) {
  return { id, ch, x: 40, y: FLOOR - 42, w: 22, h: 42, vx: 0, vy: 0, face: 1, onGround: false, on: null, jumps: CH[ch].jumps,
    coyote: 0, buffer: 0, cut: false, stun: 0, inv: 0, dashT: 0, dashCD: 0, drop: 0, carry: null, cd: 0, ammo: [], gliding: false, out: false, pts: 0, wrap: true };
}
function placePlayer(pl, x, y = FLOOR - 42) {
  Object.assign(pl, { x, y, vx: 0, vy: 0, face: 1, onGround: false, on: null, coyote: 0, buffer: 0, stun: 0, inv: 0,
    dashT: 0, dashCD: 0, pwCD: 0, pwT: 0, drop: 0, carry: null, cd: 0, ammo: [], gliding: false, jumps: CH[pl.ch].jumps });
}
const live = () => PL.filter(p => !p.out);
const nameOf = pl => CH[pl.ch].name;
const two = () => S.mode === 2;
const hard = () => S.diff === 'hard';
const keyName = (pl, a) => !two() ? (a === 'act' ? 'E' : 'Shift') : pl.id === 0 ? (a === 'act' ? 'E' : 'Q') : (a === 'act' ? 'Enter' : '/');

let FX = [];
function pop(x, y, s, color = INK) { FX.push({ kind: 't', x, y, s, color, life: 55, vy: -0.9 }); }
function burst(x, y, color, n = 10, spd = 3) { for (let i = 0; i < n; i++) FX.push({ kind: 'p', x, y, vx: rand(-spd, spd), vy: rand(-spd * 1.4, 0), life: rand(22, 42), color, r: rand(2, 4.5) }); }
function banner(s, color = MARGIN) { S.banner = { s, color, life: 90 }; announce(s); }
function shake(n) { if (!OPT.calm) S.shake = Math.max(S.shake, n); }
function award(pl, n, x, y, label) { n = Math.round(n * (hard() ? 1.25 : 1) * (twist('double') ? 2 : 1)); S.score += n; pl.pts += n; pop(x, y, label || '+' + n, two() ? P_TXT[pl.id] : INK); }

const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const boxAt = (x, y, r) => ({ x: x - r, y: y - r, w: r * 2, h: r * 2 });
const touchAny = (x, y, r) => live().find(p => overlap(p, boxAt(x, y, r))) || null;
const nearest = (x, y) => { let best = null, bd = 1e9; for (const p of live()) { const d = Math.hypot(p.x + p.w / 2 - x, p.y + p.h / 2 - y); if (d < bd) { bd = d; best = p; } } return best; };

function moveBody(b, floorOnly, extras) {
  b.x += b.vx;
  if (b.wrap) { if (b.x + b.w / 2 < 0) { b.x += W; b.wraps = (b.wraps || 0) + 1; } else if (b.x + b.w / 2 > W) { b.x -= W; b.wraps = (b.wraps || 0) + 1; } } // run off one side, come back on the other
  else b.x = clamp(b.x, 0, W - b.w);
  const prevBottom = b.y + b.h; b.y += b.vy; b.onGround = false; b.on = null;
  if (b.y < 0) { b.y = 0; if (b.vy < 0) b.vy = 0; }
  if (b.vy >= 0) {
    const list = extras ? PLAT.concat(extras) : PLAT;
    for (const p of list) {
      if (p.gone) continue;
      if (p.k !== 'floor' && (floorOnly || b.drop > 0)) continue;
      if (b.x + b.w > p.x + 2 && b.x < p.x + p.w - 2 && prevBottom <= p.y + 0.5 && b.y + b.h >= p.y) { b.y = p.y - b.h; b.vy = 0; b.onGround = true; b.on = p; break; }
    }
  }
}

function updatePlayer(pl) {
  const c = CH[pl.ch], k = CTRL[pl.id];
  pl.py = pl.y;
  let ax = (k.left ? -1 : 0) + (k.right ? 1 : 0);
  if (pl.stun > 0) { pl.stun--; ax = 0; }
  if (pl.inv > 0) pl.inv--;
  if (pl.pwCD > 0) { pl.pwCD--; if (pl.pwCD === 0 && pl.ch !== 3) tone(1046, .08, 'triangle', .04); }
  if (pl.pwT > 0) pl.pwT--;
  if (pl.drop > 0) pl.drop--;
  if (pl.cd > 0) pl.cd--;
  if (ax) pl.face = ax;
  if (k.jq) pl.buffer = 8;
  if (k.dq && pl.stun <= 0) usePower(pl);
  if (pl.dashT > 0) { pl.dashT--; pl.vx = pl.face * 11; pl.vy = 0; }
  else { const target = ax * c.speed; pl.vx += (target - pl.vx) * (pl.onGround ? 0.35 : 0.2); if (Math.abs(pl.vx) < 0.05) pl.vx = 0; }
  if (pl.onGround) { pl.coyote = 6; pl.jumps = c.jumps; pl.cut = false; }
  else if (pl.coyote > 0) { pl.coyote--; if (pl.coyote === 0) pl.jumps = Math.min(pl.jumps, c.jumps - 1); }
  if (pl.buffer > 0) pl.buffer--;
  if ((k.down || k.nq) && pl.onGround && pl.on && pl.on.k !== 'floor') { pl.drop = 10; pl.onGround = false; pl.vy = 1; }
  if (pl.buffer > 0 && pl.stun <= 0) {
    if (pl.coyote > 0) { pl.vy = -JUMP; pl.coyote = 0; pl.jumps = c.jumps - 1; pl.buffer = 0; pl.cut = false; sfx.jump(); voice(pl.ch, 'jump'); pl.onGround = false; }
    else if (pl.jumps > 0) { pl.vy = -JUMP * 0.92; pl.jumps--; pl.airJ = (pl.airJ || 0) + 1; pl.buffer = 0; pl.cut = false; sfx.air(); voice(pl.ch, 'air'); burst(pl.x + 11, pl.y + 42, BLUE, 8, 2); }
  }
  if (!k.jump && pl.vy < -4 && !pl.cut) { pl.vy *= 0.55; pl.cut = true; }
  pl.gliding = false;
  if (pl.dashT <= 0) {
    let g = G * (twist('floaty') ? .78 : 1);
    if (c.glide && k.jump && pl.vy > 0.5) { pl.gliding = true; g = G * 0.22; }
    pl.vy = Math.min(pl.vy + g, pl.gliding ? 1.7 : MAXFALL);
  }
  // In co-op, a teammate's head is a platform you can stand on.
  const heads = PL.filter(o => o !== pl && !o.out).map(o => ({ x: o.x, y: o.y, w: o.w, k: 'head' }));
  const wasAir = !pl.onGround;
  moveBody(pl, false, heads.length ? heads : null);
  if (wasAir && pl.onGround) FX.push({ kind: 'p', x: pl.x + 11, y: pl.y + 42, vx: 0, vy: 0, life: 10, color: '#c9d8ee', r: 5 });
}
function hurt(pl, stun, kx) { S.ps.hits++; pl.stun = stun; pl.inv = 70; pl.vx = kx; pl.vy = -5; pl.dashT = 0; shake(6); sfx.bad(); voice(pl.ch, 'hurt'); pop(pl.x + 11, pl.y - 8, ['Ouch!', 'Oof!', 'Hey!', 'Eek!'][ri(0, 3)], MARGIN); }

// ---------- the class dog (in every period) ----------
// ---------- character powers (press the power key) ----------
const PW_CD = [1200, 720, 600, 50]; // cooldowns in frames
const PW_NAME = ['Beat the Bell', 'Brain Scan', 'Stage Presence', 'Kickflip Dodge'];
function usePower(pl) {
  if (pl.pwCD > 0) { if (pl.ch !== 3) tone(180, .08, 'square', .03); return; }
  pl.pwCD = PW_CD[pl.ch];
  if (pl.ch === 0) { S.freeze = 300; banner('Caryl beats the bell! The clock is frozen for 5 seconds.', BLUE); tone(1200, .3, 'triangle', .05, -400); }
  else if (pl.ch === 1) { S.reveal = 240; banner('Brain Scan! Rod spots every item.', GREEN); tone(500, .3, 'sine', .05, 600); }
  else if (pl.ch === 2) { pl.pwT = 180; banner('Stage Presence! Nobody notices Amber.', '#8e4ec6'); tone(700, .25, 'triangle', .05, 300); }
  else { pl.dashT = 11; pl.inv = Math.max(pl.inv, 16); sfx.dash(); burst(pl.x + 11, pl.y + 40, '#9fa7b5', 8, 2); return; }
  voice(pl.ch, 'cheer'); burst(pl.x + 11, pl.y + 10, PENCIL, 14, 3);
}
function drawReveal(list) {
  const pulse = OPT.calm ? 0 : Math.sin(S.tick * .2) * 3;
  ctx.save(); ctx.strokeStyle = PENCIL; ctx.lineWidth = 3;
  for (const [x, y] of list) { ctx.beginPath(); ctx.arc(x, y, 18 + pulse, 0, Math.PI * 2); ctx.stroke(); text('▼', x, y - 24 + pulse, 18, FD, GREEN, 'center'); }
  ctx.restore();
}
function drawPowerChips() {
  PL.forEach((pl, n) => {
    if (pl.out) return;
    const x = 704, y = 504 - n * 32, w = 242, f = pl.pwCD > 0 ? 1 - pl.pwCD / PW_CD[pl.ch] : 1;
    ctx.save(); ctx.fillStyle = 'rgba(247,249,252,.95)'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(x, y, w, 28, 8, true);
    ctx.fillStyle = '#e3e7ef'; rr(x + 128, y + 8, 104, 13, 5);
    ctx.fillStyle = f >= 1 ? GREEN : (two() ? P_COL[pl.id] : PENCIL); if (f > .03) rr(x + 128, y + 8, 104 * f, 13, 5);
    fitText((two() ? 'P' + (pl.id + 1) + ' ' : '') + PW_NAME[pl.ch], x + 10, y + 19, 112, 14, FD, INK);
    if (f >= 1) fitText('READY · ' + keyLabel(BIND[two() && pl.id ? 'p2' : 'p1'].dash), x + 180, y + 18, 100, 11, FD, '#fff', 'center');
    ctx.restore();
  });
}
let DOGS = [];
function makeDog(x, dir) { return { x, y: FLOOR - 26, w: 40, h: 26, vx: 0, vy: 0, face: dir, onGround: false, on: null, drop: 0, cool: 180, flee: 0, fdir: 1, jcd: 60, bark: 0, dir, wt: 90, chase: 0 }; }
function resetDog() { DOGS = hard() || twist('dogs') ? [makeDog(880, -1), makeDog(560, 1)] : []; } // Difficult: two class dogs
const ignoredByDogs = pl => pl.inv > 0 || (pl.ch === 2 && pl.pwT > 0); // Amber's Stage Presence
function updateDogs() { for (const d of DOGS) updateDog(d); }
function updateDog(d) {
  if (d.cool > 0) d.cool--; if (d.flee > 0) d.flee--; if (d.jcd > 0) d.jcd--; if (d.drop > 0) d.drop--; if (d.bark > 0) d.bark--;
  // Mostly wanders. Now and then it notices the nearest student and trots after them for a moment, then loses interest.
  if (--d.wt <= 0) {
    if (d.cool <= 0 && Math.random() < .35) { d.chase = 100; d.wt = 110; }
    else { d.chase = 0; d.wt = ri(60, 170); d.dir = [-1, -1, 0, 1, 1][ri(0, 4)]; }
  }
  let dir = d.dir;
  if (d.chase > 0) {
    d.chase--;
    const t = live().filter(p => !ignoredByDogs(p)).sort((a, b) => Math.abs(a.x - d.x) - Math.abs(b.x - d.x))[0];
    if (t) {
      const dx = t.x + t.w / 2 - (d.x + d.w / 2), dy = t.y + t.h - (d.y + d.h);
      dir = Math.abs(dx) > 12 ? Math.sign(dx) : 0;
      if (d.onGround && dy < -40 && Math.abs(dx) < 170 && d.jcd <= 0) { d.vy = -11.4; d.jcd = ri(45, 80); d.onGround = false; }
      else if (d.onGround && dy > 50 && d.on && d.on.k !== 'floor' && Math.random() < .05) { d.drop = 12; d.onGround = false; d.vy = 1; }
    } else d.chase = 0;
  } else if (d.onGround) {
    if (d.jcd <= 0 && Math.random() < .012) { d.vy = -11.4; d.jcd = ri(50, 110); d.onGround = false; }
    else if (d.on && d.on.k !== 'floor' && Math.random() < .005) { d.drop = 12; d.onGround = false; d.vy = 1; }
  }
  for (const o of DOGS) if (o !== d && Math.abs(o.x - d.x) < 46 && Math.abs(o.y - d.y) < 30) dir = Math.sign(d.x - o.x) || 1; // dogs spread out
  if (d.flee > 0) dir = d.fdir;
  if (d.x <= 0) { d.dir = 1; if (dir < 0) dir = 1; } else if (d.x >= W - d.w) { d.dir = -1; if (dir > 0) dir = -1; }
  const sp = d.flee > 0 ? 3.6 : d.chase > 0 ? 2.7 : 2.3;
  d.vx += (dir * sp - d.vx) * 0.18;
  if (Math.abs(d.vx) > .2) d.face = Math.sign(d.vx);
  d.vy = Math.min(d.vy + G, MAXFALL);
  moveBody(d, false);
  const per = PERIODS[S.pi];
  if (S.pi === 4 && d.y + d.h > per.water) { d.y = per.water - d.h; d.vy = 0; d.onGround = true; d.on = null; } // it paddles
  if (d.cool > 0) return;
  for (const pl of live()) {
    if (ignoredByDogs(pl) || !overlap(pl, d)) continue;
    hurt(pl, 30, d.face * 5); sfx.bark(); d.bark = 40; d.flee = 120; d.chase = 0; d.fdir = Math.sign(d.x - pl.x) || 1; S.ps.dog++;
    for (const o of DOGS) o.cool = Math.max(o.cool, o === d ? 300 : 150); // no dog pile-ups
    const msg = per.onDog ? per.onDog(pl) : null;
    banner(msg || 'Woof! A dog knocked ' + (two() ? nameOf(pl) : 'you') + ' over!', '#b5793f');
    break;
  }
}
function drawDog(d) {
  ctx.save(); ctx.translate(d.x + d.w / 2, d.y + d.h); ctx.scale(d.face, 1); ctx.strokeStyle = INK; ctx.lineWidth = 2;
  const t = S.tick, moving = Math.abs(d.vx) > .4, l = moving ? Math.sin(t * .4) * 4 : 0, spot = DOGS.indexOf(d) === 1;
  ctx.fillStyle = spot ? '#e9e4da' : '#b5793f'; rr(-12 + l, -9, 5, 9, 2, true); rr(8 - l, -9, 5, 9, 2, true);
  ctx.beginPath(); ctx.moveTo(-16, -18); ctx.lineTo(-24, -26 + Math.sin(t * .6) * 4); ctx.stroke();
  rr(-18, -22, 34, 14, 7, true); circ(18, -24, 9, true);
  if (spot) { ctx.fillStyle = '#3b3b3b'; circ(-6, -17, 3.5); circ(4, -14, 2.5); }
  ctx.fillStyle = spot ? '#3b3b3b' : '#7a4f27'; ctx.beginPath(); ctx.ellipse(13, -27, 4, 7, .4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = spot ? BLUE : MARGIN; rr(-4, -23, 12, 4, 2); ctx.fillStyle = PENCIL; circ(6, -18, 2.5);
  ctx.fillStyle = INK; circ(21, -26, 1.5); circ(27, -22, 2.5);
  ctx.restore();
  if (d.chase > 0 && d.cool <= 0) text('?', d.x + d.w / 2 + d.face * 14, d.y - 4, 16, FD, '#b5793f', 'center');
  if (d.bark > 0) fitText('WOOF!', d.x + d.w / 2, d.y - 10, 80, 16, FD, '#b5793f', 'center');
}
function drawDogEyes() { for (const d of DOGS) { const ex = d.x + d.w / 2 + d.face * 21, ey = d.y + d.h - 26; ctx.fillStyle = '#ffe66d'; circ(ex, ey, 2.4); circ(ex - d.face * 5, ey + 1, 2); } }

// ---------- computer science quiz (Period 1) ----------
const QUIZ = [
  { q: 'What language is this?', code: 'print("Hello, world!")', o: ['Python', 'Java', 'C', 'HTML'], a: 0 },
  { q: 'What language is this?', code: 'System.out.println("Hi");', o: ['Python', 'Java', 'Ruby', 'Swift'], a: 1 },
  { q: 'What language is this?', code: '<h1>Hello</h1>', o: ['SQL', 'Python', 'HTML', 'C#'], a: 2 },
  { q: 'What language is this?', code: 'SELECT * FROM students;', o: ['SQL', 'HTML', 'Java', 'CSS'], a: 0 },
  { q: 'What language is this?', code: 'console.log("Hi");', o: ['C', 'JavaScript', 'Pascal', 'SQL'], a: 1 },
  { q: 'In logic, what is TRUE AND FALSE?', o: ['TRUE', 'FALSE', 'MAYBE', 'ERROR'], a: 1 },
  { q: 'In logic, what is TRUE OR FALSE?', o: ['TRUE', 'FALSE', 'ERROR', 'NULL'], a: 0 },
  { q: 'In logic, what is NOT TRUE?', o: ['TRUE', 'MAYBE', 'FALSE', 'YES'], a: 2 },
  { q: 'Which symbol means AND in most languages?', o: ['&&', '||', '!', '=='], a: 0 },
  { q: 'Which symbol means OR in most languages?', o: ['&&', '||', '!!', '=='], a: 1 },
  { q: 'Which is the oldest programming language?', o: ['Python', 'Fortran', 'Java', 'JavaScript'], a: 1 },
  { q: 'What does CPU stand for?', o: ['Central Processing Unit', 'Computer Personal Unit', 'Core Power Utility', 'Central Program Upload'], a: 0 },
  { q: 'How many bits are in one byte?', o: ['4', '6', '8', '16'], a: 2 },
  { q: 'What does HTML stand for?', o: ['HyperText Markup Language', 'High Tech Modern Link', 'Home Tool Making Language', 'HyperText Machine Logic'], a: 0 },
  { q: 'Which of these is an input device?', o: ['Monitor', 'Speaker', 'Printer', 'Keyboard'], a: 3 },
  { q: 'What does RAM stand for?', o: ['Read All Memory', 'Random Access Memory', 'Run Applied Mode', 'Rapid Action Module'], a: 1 },
  { q: 'Binary uses only which digits?', o: ['0 and 1', '1 and 2', '0 to 9', 'A and B'], a: 0 }
];
function optRect(i) { return { x: 160, y: 234 + i * 52, w: 640, h: 44 }; }
function drawQuiz(z, n, goal) {
  ctx.save(); ctx.fillStyle = 'rgba(31,42,68,.55)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 3; rr(120, 70, 720, 400, 10, true);
  fitText('PAGE ' + n + ' OF ' + goal + '  ·  POP QUIZ' + (two() ? '  ·  found by ' + nameOf(z.pl) : ''), 480, 106, 680, 16, FD, GREY, 'center');
  const q = z.q;
  paraFit(q.q, 160, 118, 640, q.code ? 36 : 100, 26, FH, INK);
  if (q.code) { ctx.fillStyle = INK; rr(160, 162, 640, 44, 6); fitText(q.code, 180, 192, 600, 22, 'monospace', '#a6e3a1'); }
  z.opts.forEach((o, i) => {
    const r = optRect(i); let fill = o.x ? '#eef0f4' : '#fff', st = INK;
    if (z.res) { if (o.ok) { fill = '#d9f5d9'; st = GREEN; } else if (i === z.res.pick) { fill = '#fde0e0'; st = MARGIN; } }
    ctx.fillStyle = fill; ctx.strokeStyle = st; ctx.lineWidth = 2.5; rr(r.x, r.y, r.w, r.h, 8, true);
    ctx.fillStyle = PENCIL; ctx.strokeStyle = INK; ctx.lineWidth = 2; circ(r.x + 26, r.y + 22, 15, true); text(String(i + 1), r.x + 26, r.y + 29, 19, FD, INK, 'center');
    fitText(o.t, r.x + 56, r.y + 30, r.w - 72, 24, FH, o.x ? GREY : INK);
    if (o.x) { ctx.strokeStyle = MARGIN; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(r.x + 50, r.y + 22); ctx.lineTo(r.x + r.w - 20, r.y + 22); ctx.stroke(); fitText('Rod crossed this out', r.x + r.w - 14, r.y + 15, 200, 13, FD, MARGIN, 'right'); }
  });
  if (z.res) fitText(z.res.ok ? 'Correct! Page unlocked  +100' : 'Not quite!  −5 seconds', 480, 458, 680, 22, FD, z.res.ok ? GREEN : MARGIN, 'center');
  else fitText(PL.some(k => k.ch === 1) ? 'Press 1-4 or tap an answer. Rod: press ' + keyLabel(BIND.p1.dash) + ' to cross out a wrong one.' : 'Press 1-4 or tap an answer. The clock is paused.', 480, 458, 680, 19, FH, GREY, 'center');
  ctx.restore();
}

function pendTip(m) { const a = m.amp * Math.sin(S.mt * .035 + m.ph); return [m.px + Math.sin(a) * m.len, Math.cos(a) * m.len, a]; }

// ---------- flashlight (Period 2) ----------
const dk = document.createElement('canvas'); dk.width = W; dk.height = H; const dkx = dk.getContext('2d');
function drawDark() {
  dkx.globalCompositeOperation = 'source-over'; dkx.clearRect(0, 0, W, H); dkx.fillStyle = 'rgba(3,5,14,.95)'; dkx.fillRect(0, 0, W, H);
  dkx.globalCompositeOperation = 'destination-out';
  const cones = [];
  for (const pl of live()) {
    const hx = pl.x + pl.w / 2, hy = pl.y + 26, f = pl.face > 0 ? 0 : Math.PI, half = .4, L = 280, ox = hx + Math.cos(f) * 12;
    let g = dkx.createRadialGradient(hx, hy, 8, hx, hy, 80); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); dkx.fillStyle = g; dkx.beginPath(); dkx.arc(hx, hy, 80, 0, Math.PI * 2); dkx.fill();
    g = dkx.createRadialGradient(ox, hy, 10, ox, hy, L); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.7, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    dkx.fillStyle = g; dkx.beginPath(); dkx.moveTo(ox, hy); dkx.arc(ox, hy, L, f - half, f + half); dkx.closePath(); dkx.fill();
    cones.push([ox, hy, f, half, L]);
  }
  const b = PERIODS[1].beaker, bx = b.x + b.w / 2, by = b.y + b.h / 2;
  const g = dkx.createRadialGradient(bx, by, 6, bx, by, 55); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); dkx.fillStyle = g; dkx.beginPath(); dkx.arc(bx, by, 55, 0, Math.PI * 2); dkx.fill();
  const tb = PERIODS[1].bin; // the trash bin glows a little so you can find it in the dark
  if (tb && tb.vis) { const ty = tb.lvl - 16, g3 = dkx.createRadialGradient(tb.x, ty, 8, tb.x, ty, 50); g3.addColorStop(0, 'rgba(0,0,0,.95)'); g3.addColorStop(1, 'rgba(0,0,0,0)'); dkx.fillStyle = g3; dkx.beginPath(); dkx.arc(tb.x, ty, 50, 0, Math.PI * 2); dkx.fill(); }
  ctx.drawImage(dk, 0, 0, W, H);
  for (const [ox, hy, f, half, L] of cones) {
    const g2 = ctx.createRadialGradient(ox, hy, 10, ox, hy, L); g2.addColorStop(0, 'rgba(255,236,150,.2)'); g2.addColorStop(1, 'rgba(255,236,150,0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.moveTo(ox, hy); ctx.arc(ox, hy, L, f - half, f + half); ctx.closePath(); ctx.fill();
  }
  drawDogEyes();
}

// ---------- periods ----------
const PERIODS = [
{ // 1
  subject: 'Comp Sci', teacher: 'Mr. Dela Cruz', room: 'Period 1 · Computer Lab', title: 'Homework Hunt', time: 60,
  brief() {
    return ['Your homework pages keep vanishing and popping up somewhere else!',
      'Grab all ' + this.goal + ' pages while you can see them. A page blinks just before it disappears.',
      'Each page comes with a computer science quiz. A wrong answer costs 5 seconds. Press 1-4 or tap.',
      hard() ? 'The class dog eats pages! If it tags you, one page flies back out.' : null].filter(Boolean);
  },
  showT() { return Math.round((hard() ? ri(110, 190) : ri(150, 250)) * (two() ? .85 : 1)); }, // two players cover more ground, so pages vanish a bit sooner
  init() {
    this.goal = two() ? 10 : 8; this.got = 0; this.quiz = null; this.deck = shuffle(QUIZ.slice()); this.qi = 0;
    this.pages = pickSpots(this.goal).map((s, i) => ({ ...s, ph: rand(0, 6), got: false, cool: 0, dx: 0, dy: 0, vis: i % 2 === 0, t: i % 2 === 0 ? this.showT() : ri(30, 120), age: 30 }));
  },
  relocate(p) {
    const taken = this.pages.filter(q => q !== p && !q.got).map(q => q.x + ',' + q.y);
    const s = pickSpots(1, q => !taken.includes(q.x + ',' + q.y) && !live().some(pl => Math.abs(pl.x + 11 - q.x) < 60 && Math.abs(pl.y + 21 - q.y) < 60))[0] || pickSpots(1)[0];
    p.x = s.x; p.y = s.y; p.lvl = s.lvl;
  },
  update() {
    const t = S.mt;
    for (const p of this.pages) {
      if (p.got) continue;
      p.dx = Math.sin(t * .02 + p.ph) * 6; p.dy = Math.sin(t * .05 + p.ph) * 4; if (p.cool > 0) p.cool--;
      p.age++;
      if (S.reveal > 0) { if (!p.vis) { this.relocate(p); p.vis = true; p.age = 0; } p.t = Math.max(p.t, 50); } // Rod's Brain Scan shows every page
      if (--p.t <= 0) {
        if (p.vis) { p.vis = false; p.t = hard() ? ri(80, 140) : ri(60, 110); burst(p.x + p.dx, p.y + p.dy, '#cfd8e6', 8, 2); } // poof
        else { this.relocate(p); p.vis = true; p.t = this.showT(); p.age = 0; burst(p.x, p.y, BLUE, 8, 2); }
      }
      if (p.vis && p.age > 10 && !p.cool && !this.quiz) { const pl = touchAny(p.x + p.dx, p.y + p.dy, 12); if (pl) this.openQuiz(p, pl); }
    }
  },
  onDog(pl) {
    if (!this.got) return 'Woof! No pages to eat, so the dog licked ' + (two() ? nameOf(pl) : 'you') + '.';
    const p = this.pages.find(q => q.got), free = pickSpots(1, s => Math.abs(s.x - pl.x) > 200)[0] || pickSpots(1)[0];
    Object.assign(p, free, { got: false, cool: 60, vis: true, t: this.showT(), age: 0 }); this.got--;
    return 'The dog ate ' + (two() ? nameOf(pl) + '\'s' : 'your') + ' homework!';
  },
  openQuiz(p, pl) {
    if (this.qi >= this.deck.length) { this.deck = shuffle(QUIZ.slice()); this.qi = 0; }
    const q = this.deck[this.qi++]; qPick = -1; sfx.air(); releaseAll();
    this.quiz = { page: p, pl, q, opts: shuffle(q.o.map((t, i) => ({ t, ok: i === q.a }))), res: null, show: 0 };
  },
  quizStep() {
    const z = this.quiz;
    if (z.res) {
      if (--z.show <= 0) {
        const p = z.page;
        if (z.res.ok) { p.got = true; this.got++; sfx.get(); burst(p.x, p.y, BLUE); award(z.pl, 100, p.x, p.y - 10); }
        else { S.ps.wrong++; S.time = Math.max(1, S.time - 300); p.cool = 100; banner('Wrong answer! −5 seconds'); }
        this.quiz = null;
      }
      return;
    }
    const rod = PL.find(k => k.ch === 1 && CTRL[k.id].dq); // Rod's power crosses out a wrong answer
    if (rod) { if (rod.pwCD > 0 || z.opts.some(o => o.x)) tone(180, .08, 'square', .03); else { const wrong = z.opts.filter(o => !o.ok); wrong[ri(0, wrong.length - 1)].x = true; rod.pwCD = PW_CD[1]; voice(1, 'cheer'); } }
    if (qPick >= 0 && qPick < z.opts.length && !z.opts[qPick].x) { const ok = z.opts[qPick].ok; z.res = { pick: qPick, ok }; z.show = 50; if (ok) sfx.get(); else sfx.bad(); }
    qPick = -1;
  },
  draw() {
    for (const p of this.pages) {
      if (p.got || !p.vis) continue;
      let a = Math.min(1, p.age / 12);
      if (p.t < 45) a = OPT.calm ? Math.max(.35, p.t / 45) : (Math.floor(p.t / 5) % 2 ? .25 : 1); // blink warning before it vanishes
      ctx.save(); ctx.globalAlpha = a; drawPage(p.x + p.dx, p.y + p.dy, Math.sin(S.tick * .04 + p.ph) * .3); ctx.restore();
    }
  },
  top() { if (this.quiz) drawQuiz(this.quiz, this.got + 1, this.goal); },
  targets() { return this.pages.filter(p => !p.got && p.vis).map(p => [p.x + p.dx, p.y + p.dy]); },
  progress() { return 'Pages ' + this.got + ' / ' + this.goal; },
  done() { return this.got >= this.goal; }
},
{ // 2
  subject: 'Chemistry', teacher: 'Ms. Okafor', room: 'Period 2 · Science Lab', title: 'Chem Lab', time: 120,
  brief() {
    return ['Power cut! Your flashlight is the only light.',
      'Pour flasks into the big beaker in the order of the ' + this.goal + '-step recipe.',
      'The mixture changes colour like real paint: red + yellow = orange, yellow + blue = green, red + blue = purple, all three = brown.',
      'Grabbed the wrong flask? Toss it in the trash bin. It vanishes and pops up somewhere new!',
      'Wrong order = foam and −5 seconds.',
      hard() ? 'The class dog loves to run off with flasks.' : null].filter(Boolean);
  },
  init() {
    const cols = ['red', 'blue', 'yellow'];
    this.goal = two() ? 7 : 5;
    this.recipe = Array.from({ length: this.goal }, () => cols[ri(0, 2)]);
    this.idx = 0; this.foam = 0; this.mix = { red: 0, yellow: 0, blue: 0 };
    this.rgb = [207, 230, 247]; this.from = this.rgb.slice(); this.to = this.rgb.slice(); this.lt = 1; this.mixName = 'Water'; this.flashT = 0;
    this.flasks = pickSpots(3, s => s.lvl <= 335).map((s, i) => ({ ...s, col: cols[i], t: 0 }));
    this.beaker = { x: 452, y: FLOOR - 50, w: 56, h: 50 };
    this.bin = { vis: false, t: 40, x: 0, lvl: 0, lid: 0, age: 0 }; this.moveBin();
  },
  // the trash bin for wrong flasks: shows up for a few seconds, blinks, vanishes, then pops up somewhere else
  binBox() { const b = this.bin; return { x: b.x - 15, y: b.lvl - 32, w: 30, h: 32 }; },
  moveBin() {
    const b = this.bin, near = this.flasks.map(f => f.x);
    const s = pickSpots(1, q => Math.abs(q.x - b.x) > 160 && !(q.pid === 'floor' && (Math.abs(q.x - 480) < 90 || q.x > 700)) && near.every(x => Math.abs(x - q.x) > 40))[0] || pickSpots(1)[0];
    if (s) { b.x = s.x; b.lvl = s.lvl; }
  },
  binUpdate() {
    const b = this.bin;
    if (--b.t <= 0) {
      if (b.vis) { b.vis = false; b.t = ri(110, 170); burst(b.x, b.lvl - 16, '#9fa7b5', 8, 2); }
      else { this.moveBin(); b.vis = true; b.age = 0; b.t = hard() ? ri(240, 330) : ri(330, 450); burst(b.x, b.lvl - 16, '#9fa7b5', 10, 3); }
    }
    if (b.lid > 0) b.lid--;
    if (!b.vis) return;
    b.age++;
    for (const pl of live()) if (pl.carry && overlap(pl, this.binBox())) {
      burst(b.x, b.lvl - 30, CHEM[pl.carry], 10, 3); sfx.get(); pop(b.x, b.lvl - 44, 'Tossed!', two() ? P_TXT[pl.id] : INK);
      pl.carry = null; pl.cd = 30; b.lid = 24;
    }
  },
  drawBin() {
    const b = this.bin; if (!b.vis) return;
    if (b.t < 90 && Math.floor(b.t / 6) % 2 === 0) return; // blinks before it vanishes
    const sc = Math.min(1, b.age / 10), x = b.x, y = b.lvl;
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc); ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.fillStyle = '#4fb06d'; ctx.beginPath(); ctx.moveTo(-13, -26); ctx.lineTo(13, -26); ctx.lineTo(10, 0); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1.5; for (const dx of [-5, 0, 5]) { ctx.beginPath(); ctx.moveTo(dx * 1.1, -22); ctx.lineTo(dx * .9, -4); ctx.stroke(); }
    ctx.save(); ctx.translate(-14, -27); ctx.rotate(b.lid > 0 ? -.7 * Math.sin(Math.PI * b.lid / 24) : 0);
    ctx.lineWidth = 2.5; ctx.fillStyle = '#7fd49a'; rr(0, -5, 28, 6, 2, true); ctx.fillStyle = INK; rr(10, -9, 8, 4, 2, true); ctx.restore();
    ctx.restore();
    if (PL.some(p => p.carry)) { ctx.save(); ctx.globalAlpha = .6 + .4 * Math.sin(S.tick * .2); fitText('TRASH', x, y - 40, 60, 13, FD, PENCIL, 'center'); ctx.restore(); }
  },
  pour(c) {
    this.mix[c]++;
    this.from = this.rgb.slice(); this.to = mixRGB(this.mix); this.lt = 0;
    const nm = mixName(this.mix);
    if (nm !== this.mixName) this.flashT = 70;
    this.mixName = nm;
    if (this.mix.red && this.mix.yellow && this.mix.blue) unlock('brown');
  },
  update() {
    if (this.lt < 1) { this.lt = Math.min(1, this.lt + 1 / 45); this.rgb = this.from.map((v, i) => Math.round(v + (this.to[i] - v) * this.lt)); }
    if (this.flashT > 0) this.flashT--;
    this.binUpdate();
    for (const f of this.flasks) {
      if (f.t > 0) {
        f.t--;
        if (f.t === 0) { const used = this.flasks.map(q => q.x + ',' + q.y); const s = pickSpots(1, q => q.lvl <= 335 && !used.includes(q.x + ',' + q.y))[0]; if (s) { f.x = s.x; f.y = s.y; } }
        continue;
      }
      const pl = live().find(p => !p.carry && p.cd <= 0 && overlap(p, boxAt(f.x, f.y, 12)));
      if (pl) { pl.carry = f.col; f.t = 50; sfx.get(); burst(f.x, f.y, CHEM[f.col], 6); }
    }
    if (this.foam > 0) this.foam--;
    for (const pl of live()) {
      if (!pl.carry || !overlap(pl, this.beaker) || this.idx >= this.goal) continue;
      const need = this.recipe[this.idx];
      if (pl.carry === need) { this.idx++; this.pour(need); sfx.get(); burst(480, FLOOR - 56, CHEM[need], 16); award(pl, 150, 480, FLOOR - 70); }
      else { this.foam = 90; S.ps.foam++; S.time = Math.max(1, S.time - 300); hurt(pl, 30, pl.x < 470 ? -4 : 4); burst(480, FLOOR - 56, '#fff', 26, 4); banner('KABLOOEY! −5 seconds'); }
      pl.carry = null;
    }
  },
  onDog(pl) { if (!pl.carry) return null; const c = pl.carry; pl.carry = null; pl.cd = 40; return 'The dog ran off with the ' + c + ' flask!'; },
  draw() {
    for (const f of this.flasks) if (f.t <= 0) drawFlask(f.x, f.y + Math.sin(S.tick * .08 + f.x) * 2, f.col);
    this.drawBin();
    const b = this.beaker; ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.fillStyle = rgbStr(this.rgb); ctx.globalAlpha = .9; ctx.fillRect(b.x + 4, b.y + 16, b.w - 8, b.h - 18); ctx.globalAlpha = 1;
    if (this.lt < 1) { ctx.fillStyle = rgbStr(this.to); for (let i = 0; i < 4; i++) circ(b.x + 10 + i * 12, b.y + 18 + Math.sin(S.tick * .4 + i) * 3, 4 * (1 - this.lt) + 1); }
    for (let i = 0; i < 3; i++) { ctx.fillStyle = 'rgba(255,255,255,.7)'; circ(b.x + 12 + i * 16, b.y + 20 - ((S.tick * 0.6 + i * 20) % 14), 2.5); }
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + 4, b.y + 4); ctx.lineTo(b.x + 4, b.y + b.h); ctx.lineTo(b.x + b.w - 4, b.y + b.h); ctx.lineTo(b.x + b.w - 4, b.y + 4); ctx.lineTo(b.x + b.w, b.y); ctx.stroke();
    ctx.lineWidth = 1; for (let y = b.y + 14; y < b.y + b.h; y += 9) { ctx.beginPath(); ctx.moveTo(b.x + b.w - 12, y); ctx.lineTo(b.x + b.w - 4, y); ctx.stroke(); }
    if (this.foam > 0) { ctx.fillStyle = '#fff'; for (let i = 0; i < 9; i++) circ(b.x + b.w / 2 + Math.sin(i * 1.7 + S.tick * .1) * 30, b.y - 4 - i * 3 + Math.cos(i) * 4, 9 + (i % 3) * 3, true); }
    ctx.restore();
  },
  hud() {
    const cw = 92 + this.goal * 22;
    ctx.save(); ctx.translate(76, 64); ctx.fillStyle = '#fffbe0'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(0, 0, cw, 36, 6, true);
    text('Recipe', 10, 24, 16, FD, INK);
    this.recipe.forEach((c, i) => {
      const cx = 88 + i * 22;
      ctx.fillStyle = CHEM[c]; ctx.globalAlpha = i < this.idx ? .25 : 1; circ(cx, 18, 7.5, true);
      if (OPT.sym) text(c[0].toUpperCase(), cx, 22, 10, FD, c === 'yellow' ? INK : '#fff', 'center');
      ctx.globalAlpha = 1;
      if (i === this.idx) { ctx.strokeStyle = MARGIN; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, 18, 11, 0, Math.PI * 2); ctx.stroke(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; }
    });
    // beaker colour readout
    const mx = cw + 8, pulse = this.flashT > 0 && this.flashT % 14 < 7;
    ctx.fillStyle = '#fffbe0'; ctx.strokeStyle = pulse ? MARGIN : INK; ctx.lineWidth = pulse ? 3 : 1.5; rr(mx, 0, 190, 36, 6, true);
    ctx.fillStyle = rgbStr(this.rgb); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; circ(mx + 18, 18, 10, true);
    fitText('Beaker: ' + this.mixName, mx + 34, 24, 148, 17, FH, INK);
    ctx.restore();
    const msg = this.bin.vis ? 'Wrong flask? Toss it in the trash bin!' : 'The trash bin is moving... watch for it!';
    ctx.save(); ctx.fillStyle = 'rgba(247,249,252,.95)'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(14, 506, 400, 28, 8, true);
    fitText(msg, 26, 526, 370, 17, FH, INK); ctx.restore();
  },
  targets() { const t = this.flasks.filter(f => f.t <= 0).map(f => [f.x, f.y]); if (this.bin.vis) t.push([this.bin.x, this.bin.lvl - 16]); return t; },
  progress() { return 'Recipe ' + this.idx + ' / ' + this.goal; },
  done() { return this.idx >= this.goal; }
},
{ // 3
  subject: 'Lunch', teacher: 'Cafeteria Crew', room: 'Period 3 · Cafeteria', title: 'Cafeteria Chaos', time: 75,
  brief() { return ['FOOD FIGHT! Lunch is raining from the ceiling.', 'Catch ' + this.per + ' milk, ' + this.per + ' chicken and ' + this.per + ' cupcakes.', 'Dodge flying tomatoes and meatloaf, and never catch a moldy sandwich or fish bones!', hard() ? 'The hungry dog steals food if it catches you.' : null].filter(Boolean); },
  init() { this.per = two() ? 10 : 8; this.goal = this.per * 3; this.items = []; this.got = 0; this.c = { milk: 0, chicken: 0, cupcake: 0 }; this.st = 30; this.ft = 90; this.bt = 120; },
  update() {
    if (--this.st <= 0) {
      this.st = Math.round(ri(26, 42) * (two() ? .78 : 1));
      const need = ['milk', 'chicken', 'cupcake'].filter(k => this.c[k] < this.per);
      if (need.length) this.items.push({ k: need[ri(0, need.length - 1)], good: true, x: rand(80, 900), y: -20, vy: rand(1.4, 2.1), ph: rand(0, 6) });
    }
    if (--this.bt <= 0) { this.bt = ri(hard() ? 55 : 75, hard() ? 95 : 130); this.items.push({ k: Math.random() < .5 ? 'mold' : 'fish', bad: true, x: rand(80, 900), y: -20, vy: rand(1.8, 2.6), ph: rand(0, 6) }); } // spoiled food: do not catch
    const left = S.time / S.total;
    if (--this.ft <= 0) {
      this.ft = ri(40, 80) * (0.55 + left * 0.6) * (two() ? .85 : 1);
      const fromL = Math.random() < .5, k = ['tomato', 'meat', 'tomato', 'pie'][ri(0, 3)];
      this.items.push({ k, x: fromL ? -10 : W + 10, y: rand(170, 470), vx: (fromL ? 1 : -1) * rand(4, 6.2), vy: rand(-4.5, -1.5), rot: 0 });
    }
    for (const it of this.items) {
      if (it.bad) {
        it.y += it.vy; it.x += Math.sin(S.mt * .05 + it.ph) * .5;
        const pl = live().find(q => q.inv <= 0 && overlap(q, boxAt(it.x, it.y, 11)));
        if (pl) { it.dead = true; S.ps.food++; hurt(pl, 40, 0); burst(it.x, it.y, '#7ac35b', 14); banner(it.k === 'mold' ? 'Yuck! A moldy sandwich!' : 'Ew! Fish bones!', '#5a8f3c'); }
        else if (it.y > FLOOR - 12) { it.dead = true; burst(it.x, FLOOR - 4, '#7ac35b', 8, 2); }
        continue;
      }
      if (it.good) {
        it.y += it.vy; it.x += Math.sin(S.mt * .05 + it.ph) * .6;
        const pl = touchAny(it.x, it.y, 13);
        if (pl) { it.dead = true; if (this.c[it.k] < this.per) { this.c[it.k]++; this.got++; sfx.get(); award(pl, 80, it.x, it.y - 10); } else pop(it.x, it.y - 10, 'Full!', GREY); burst(it.x, it.y, '#fff', 6); }
        else if (it.y > FLOOR - 12) { it.dead = true; burst(it.x, FLOOR - 4, '#fff', 8, 2); }
      } else {
        it.vy += 0.11; it.x += it.vx; it.y += it.vy; it.rot += .2;
        const pl = live().find(p => p.inv <= 0 && overlap(p, boxAt(it.x, it.y, 9)));
        if (pl) { it.dead = true; S.ps.food++; hurt(pl, 45, it.vx > 0 ? 4 : -4); burst(it.x, it.y, it.k === 'meat' ? '#7b4a2a' : '#e4473f', 14); banner(it.k === 'meat' ? 'Mystery meatloaf to the face!' : it.k === 'pie' ? 'Pie-d!' : 'Splat!'); }
        else if (it.x < -40 || it.x > W + 40 || it.y > FLOOR) { if (it.y > FLOOR - 5) burst(it.x, FLOOR - 3, '#e4473f', 5, 2); it.dead = true; }
      }
    }
    this.items = this.items.filter(i => !i.dead);
  },
  onDog() {
    const have = ['milk', 'chicken', 'cupcake'].filter(k => this.c[k] > 0);
    if (!have.length) return null;
    const k = have[ri(0, have.length - 1)]; this.c[k]--; this.got--;
    return 'The dog gobbled a ' + (k === 'chicken' ? 'chicken leg' : k) + '!';
  },
  draw() {
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 2;
    for (const it of this.items) {
      if (it.good) { drawFood(it.k, it.x, it.y); continue; }
      if (it.bad) {
        ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(Math.sin(S.tick * .1 + it.ph) * .3);
        ctx.setLineDash([4, 4]); ctx.strokeStyle = MARGIN; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = INK;
        if (it.k === 'mold') { ctx.fillStyle = '#c9b27a'; rr(-11, -9, 22, 18, 5, true); ctx.fillStyle = '#7ac35b'; circ(-4, -2, 3.5); circ(4, 3, 2.5); circ(5, -5, 2); }
        else { ctx.strokeStyle = '#7d8aa3'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(8, 0); for (let k = -6; k <= 4; k += 4) { ctx.moveTo(k, -6); ctx.lineTo(k, 6); } ctx.stroke(); ctx.fillStyle = '#9aa3b2'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(15, -6); ctx.lineTo(15, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); circ(-13, 0, 5, true); text('x', -13, 3, 9, FD, MARGIN, 'center'); }
        ctx.strokeStyle = 'rgba(90,143,60,.8)'; ctx.lineWidth = 1.5; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(k * 7, -12); ctx.quadraticCurveTo(k * 7 + 4, -18, k * 7, -24 - Math.sin(S.tick * .2 + k) * 2); ctx.stroke(); }
        ctx.restore(); continue;
      }
      ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot);
      if (it.k === 'tomato') { ctx.fillStyle = '#e4473f'; circ(0, 0, 9, true); ctx.fillStyle = '#5cb85c'; rr(-3, -11, 6, 4, 2); }
      else if (it.k === 'meat') { ctx.fillStyle = '#7b4a2a'; rr(-11, -7, 22, 14, 4, true); ctx.fillStyle = '#b5793f'; rr(-7, -4, 6, 3, 1); rr(2, 1, 6, 3, 1); }
      else { ctx.fillStyle = '#f2d58a'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; circ(0, -2, 6); }
      ctx.restore();
    }
    ctx.restore();
  },
  hud() {
    ctx.save();
    ['milk', 'chicken', 'cupcake'].forEach((k, i) => {
      const x = 76 + i * 118, y = 64; ctx.fillStyle = 'rgba(247,249,252,.92)'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(x, y, 110, 34, 8, true);
      ctx.save(); ctx.translate(x + 17, y + 14); ctx.scale(.7, .7); drawFood(k, 0, 0); ctx.restore();
      fitText(this.c[k] + ' / ' + this.per, x + 38, y + 25, 64, 19, FH, this.c[k] >= this.per ? GREEN : INK);
    });
    ctx.restore();
  },
  targets() { return this.items.filter(i => i.good).map(i => [i.x, i.y]); },
  progress() { return 'Food ' + this.got + ' / ' + this.goal; },
  done() { return this.got >= this.goal; }
},
{ // 4
  subject: 'Hall Conduct', teacher: 'Dean Vilchez', room: 'Period 4 · Library', title: 'Yearbook Sneak', time: 90,
  brief() {
    return ['Get ' + this.goal + ' classmates to sign your yearbook. They sit somewhere new every time.',
      'The ceiling lamps swing slowly back and forth. Wait for the light to pass, then move.',
      'A lamp has to spot you for a moment before you are caught, so keep moving. Shelves and desks cast safe shadows.',
      'Caught = detention slip (−1 heart).'];
  },
  need() { return (hard() ? 16 : 28) + (two() ? 6 : 0); }, // two bodies to hide, so lamps take a little longer to catch // frames in the light before you are caught
  init() {
    this.goal = two() ? 6 : 5;
    const n = hard() ? 4 : 3; this.lights = [];
    for (const gap of [200, 150, 130]) {
      if (this.lights.length >= n) break;
      this.lights = [];
      for (const x of shuffle([250, 410, 560, 720, 870])) if (this.lights.length < n && this.lights.every(l => Math.abs(l.ox - x) >= gap))
        this.lights.push({ ox: x, oy: 12, base: Math.PI / 2, a: Math.PI / 2, amp: rand(.35, .5), sp: rand(.007, .011) * (hard() ? 1.3 : 1), half: hard() ? .16 : .14, len: 540, ph: rand(0, 6) });
    }
    const plats = PLAT.filter(p => p.k !== 'top');
    this.kids = []; let tries = 0;
    while (this.kids.length < this.goal && tries++ < 600) {
      const p = plats[ri(0, plats.length - 1)], x = rand(p.x + 16, p.x + p.w - 16), y = p.y - 26;
      if (p.k === 'floor' && x < 120) continue;
      if (this.kids.some(k => Math.hypot(k.x - x, k.y - y) < 80)) continue;
      this.kids.push({ x, y, look: NPC_LOOKS[this.kids.length % NPC_LOOKS.length], got: false, face: Math.random() < .5 ? 1 : -1 });
    }
    this.got = 0; this.aim();
    PL.forEach(pl => { pl.spot = 0; });
  },
  aim() { for (const l of this.lights) l.a = l.base + Math.sin(S.mt * l.sp + l.ph) * l.amp; },
  update() {
    this.aim();
    for (const k of this.kids) {
      if (k.got) continue;
      const pl = touchAny(k.x, k.y + 10, 16);
      if (pl) { k.got = true; this.got++; sfx.get(); burst(k.x, k.y - 10, PENCIL, 10); award(pl, 120, k.x, k.y - 24, 'Signed!'); }
    }
    for (const pl of live()) {
      if (pl.inv > 0 || (pl.ch === 2 && pl.pwT > 0)) { pl.spot = 0; continue; } // Amber's power: the lamps ignore her
      const px = pl.x + pl.w / 2, lit = this.lights.some(l => seen(l, px, pl.y + 8) || seen(l, px, pl.y + 30));
      pl.spot = lit ? (pl.spot || 0) + 1 : Math.max(0, (pl.spot || 0) - 2);
      if (lit && pl.spot === 1) tone(880, .06, 'square', .02);
      if (pl.spot < this.need(pl)) continue;
      pl.spot = 0; S.hearts--; S.catches++; sfx.fail(); shake(8);
      if (S.hearts <= 0) { endPeriod('Too many detention slips. Dean Vilchez is calling home.', false); return; }
      banner('Spotted! Detention slip (−1 heart)');
      placePlayer(pl, 30 + pl.id * 30, 190); pl.inv = 100;
    }
  },
  draw() {
    ctx.save();
    for (const l of this.lights) {
      const pts = castCone(l), fl = OPT.calm ? 0 : Math.sin(S.mt * .08 + l.ph) * .04;
      ctx.fillStyle = 'rgba(242,182,50,' + (.3 + fl) + ')'; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(l.ox, 0); ctx.lineTo(l.ox, 8); ctx.stroke();
      ctx.save(); ctx.translate(l.ox, 10); ctx.rotate(l.a - Math.PI / 2); ctx.fillStyle = '#55607a';
      ctx.beginPath(); ctx.moveTo(-16, 12); ctx.lineTo(-8, -2); ctx.lineTo(8, -2); ctx.lineTo(16, 12); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe66d'; circ(0, 12, 5, true); ctx.restore();
    }
    ctx.restore();
    for (const k of this.kids) {
      drawKid(k.x, k.y + 26, { ...k.look, face: k.face, sit: true, wave: k.got, t: S.tick });
      ctx.save(); ctx.translate(k.x + k.face * 12, k.y + 12); ctx.fillStyle = k.got ? '#7ac35b' : BLUE; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(-6, -5, 12, 9, 2, true); ctx.restore();
      if (k.got) text('✓', k.x, k.y - 28, 20, FD, GREEN, 'center'); else text('?', k.x, k.y - 30 + Math.sin(S.tick * .1 + k.x) * 2, 18, FD, BLUE, 'center');
    }
    for (const pl of live()) { // "being spotted" meter
      if (!pl.spot) continue;
      const f = Math.min(1, pl.spot / this.need(pl)), x = pl.x + pl.w / 2 - 18, y = pl.y - 22;
      ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(x, y, 36, 8, 4, true);
      ctx.fillStyle = MARGIN; if (f > .05) rr(x + 1, y + 1, 34 * f, 6, 3); ctx.restore();
      text('!', pl.x + pl.w / 2, y - 4, 16, FD, MARGIN, 'center');
    }
  },
  targets() { return this.kids.filter(k => !k.got).map(k => [k.x, k.y + 8]); },
  progress() { return 'Signatures ' + this.got + ' / ' + this.goal; },
  done() { return this.got >= this.goal; }
},
{ // 5
  subject: 'Final Escape', teacher: 'Janitor Sal', room: 'Period 5 · Last Bell', title: 'Last Bell', time: 70,
  brief() { return ['The mop bucket tipped and the floor is flooding!', 'Dodge buckets, swinging mops and crumbling shelves.', 'Collect the ' + this.goal + ' locker codes, then reach the exit at the top.', two() ? 'Touch the water and you are out, but grabbing a locker code pulls your partner back in!' : 'Paper airplanes knock you around. Don\'t touch the water!']; },
  water: FLOOR + 6,
  init() {
    this.goal = two() ? 4 : 3;
    this.got = 0; this.water = FLOOR + 6; this.delay = 240; this.planes = []; this.pt = 90; this.rolls = []; this.rt = 40;
    this.pend = [{ px: 340, len: 215, amp: .85, ph: 0 }, { px: 690, len: 225, amp: .8, ph: 2 }];
    this.crumb = shuffle(PLAT.filter(p => p.k === 'shelf' && p.y > 200 && p.y < 345)).slice(0, 4);
    const ban = new Set(this.crumb.map(p => p.id)), used = new Set(); // locker codes: random shelves, one per shelf, never on a crumbling one
    this.notes = shuffle(SPOTS.filter(q => q.lvl < 345 && q.pid !== 'floor' && !ban.has(q.pid))).filter(q => !used.has(q.pid) && used.add(q.pid)).slice(0, this.goal).map(q => ({ ...q, n: ri(0, 9), got: false }));
    this.door = { x: 455, y: 85, w: 50, h: 60 };
  },
  update() {
    if (this.delay > 0) this.delay--; else this.water -= 0.11 + (1 - S.time / S.total) * 0.03;
    for (const p of this.crumb) {
      if (live().some(pl => pl.on === p) && !p.cr && !p.gone) p.cr = 1;
      if (p.cr > 0) { p.cr++; if (p.cr === 40) { p.gone = true; burst(p.x + p.w / 2, p.y, '#a7774a', 12, 3); } if (p.cr >= 170) { p.gone = false; p.cr = 0; } }
    }
    if (--this.rt <= 0) { this.rt = ri(80, 130); if (this.water > FLOOR - 30) this.rolls.push({ x: W + 20, vx: -rand(3, 4.2), r: 0 }); }
    for (const b of this.rolls) {
      b.x += b.vx; b.r += b.vx * .05;
      const pl = live().find(p => p.inv <= 0 && overlap(p, { x: b.x - 13, y: FLOOR - 26, w: 26, h: 26 }));
      if (pl) { hurt(pl, 30, b.vx > 0 ? 5 : -5); b.x += b.vx * 10; banner('Bucket bash!'); }
      if (b.x < -30 || this.water < FLOOR - 26) b.dead = true;
    }
    this.rolls = this.rolls.filter(b => !b.dead);
    for (const m of this.pend) {
      const [tx, ty] = pendTip(m);
      for (const pl of live()) {
        if (pl.inv > 0) continue;
        if (overlap(pl, boxAt(tx, ty + 6, 15))) { hurt(pl, 30, tx > pl.x ? -5 : 5); banner('Swinging mop! Watch the timing'); } // only the mop head hurts, not the handle
      }
    }
    for (const n of this.notes) {
      if (n.got) continue;
      const pl = touchAny(n.x, n.y, 13);
      if (pl) {
        n.got = true; this.got++; sfx.get(); burst(n.x, n.y, PENCIL, 10); award(pl, 120, n.x, n.y - 12, 'Code: ' + n.n);
        const o = PL.find(p => p.out); // Two-Player: a locker code pulls a swept-away partner back in
        if (o && n.y + 26 < this.water - 10) { placePlayer(o, n.x - 11 + (n.x > 480 ? -30 : 30), n.y + 26 - 42); o.out = false; o.inv = 90; burst(o.x + 11, o.y + 20, BLUE, 14, 3); banner(nameOf(o) + ' is back in!', GREEN); }
        if (this.got === this.goal) banner('Exit unlocked! Get to the top!', GREEN);
      }
    }
    if (--this.pt <= 0) {
      this.pt = ri(45, 85) * (two() ? .85 : 1);
      const fromL = Math.random() < .5;
      this.planes.push({ x: fromL ? -20 : W + 20, y: rand(50, Math.max(60, Math.min(470, this.water - 30))), vx: (fromL ? 1 : -1) * rand(3, 4.5), ph: rand(0, 6), yy: 0 });
    }
    for (const p of this.planes) {
      p.x += p.vx; p.yy = p.y + Math.sin(S.mt * .06 + p.ph) * 16;
      const pl = live().find(q => q.inv <= 0 && overlap(q, boxAt(p.x, p.yy, 10)));
      if (pl) { p.dead = true; hurt(pl, 20, p.vx > 0 ? 6 : -6); banner('Incoming paper airplane!', BLUE); }
      if (p.x < -40 || p.x > W + 40) p.dead = true;
    }
    this.planes = this.planes.filter(p => !p.dead);
    for (const pl of live()) {
      if (pl.y + pl.h <= this.water + 5) continue;
      sfx.splash(); burst(pl.x + 11, this.water, BLUE, 20, 4); pl.out = true;
      if (live().length === 0) { endPeriod(two() ? 'Everyone got swept away by the mop water!' : 'Swept away by mop water!', true); return; }
      banner(nameOf(pl) + ' got swept away! Keep going!', BLUE);
    }
  },
  draw() {
    const d = this.door, open = this.got >= this.goal; ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
    ctx.fillStyle = open ? '#7ac35b' : '#8a5a2e'; rr(d.x, d.y, d.w, d.h, 3, true); ctx.fillStyle = '#cfe6f7'; rr(d.x + 12, d.y + 8, 26, 16, 2, true); ctx.fillStyle = PENCIL; circ(d.x + 40, d.y + 36, 3, true);
    ctx.fillStyle = open ? GREEN : MARGIN; rr(d.x - 4, d.y - 20, 58, 16, 3, true); fitText(open ? 'EXIT' : 'LOCKED', d.x + 25, d.y - 8, 52, 11, FD, '#fff', 'center');
    if (!open) { ctx.fillStyle = '#9fa7b5'; rr(d.x + 30, d.y + 30, 14, 12, 2, true); }
    ctx.restore();
    for (const n of this.notes) if (!n.got) { ctx.save(); ctx.translate(n.x, n.y + Math.sin(S.tick * .07 + n.x) * 3); ctx.rotate(-.1); ctx.fillStyle = '#ffe66d'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.fillRect(-11, -11, 22, 22); ctx.strokeRect(-11, -11, 22, 22); text(String(n.n), 0, 7, 16, FD, INK, 'center'); ctx.restore(); }
    for (const p of this.planes) drawPlane(p.x, p.yy, p.vx > 0 ? 1 : -1);
    for (const m of this.pend) { const [tx, ty, a] = pendTip(m); ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(m.px, 0); ctx.lineTo(tx, ty); ctx.stroke(); ctx.translate(tx, ty); ctx.rotate(-a); ctx.fillStyle = '#c9b037'; ctx.lineWidth = 2; rr(-14, -4, 28, 14, 4, true); ctx.fillStyle = '#f2f2f2'; for (let i = -10; i <= 10; i += 5) ctx.fillRect(i - 1, 8, 2, 9); ctx.restore(); }
    for (const b of this.rolls) { ctx.save(); ctx.translate(b.x, FLOOR - 13); ctx.rotate(b.r); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.fillStyle = PENCIL; ctx.beginPath(); ctx.moveTo(-13, -13); ctx.lineTo(13, -13); ctx.lineTo(10, 13); ctx.lineTo(-10, 13); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#9fa7b5'; ctx.fillRect(-13, -13, 26, 5); ctx.restore(); }
  },
  top() {
    const wy = this.water; ctx.save(); ctx.fillStyle = 'rgba(58,123,213,.55)'; ctx.beginPath(); ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) ctx.lineTo(x, wy + Math.sin(x * .05 + S.tick * .12) * 3);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 2; ctx.beginPath(); for (let x = 0; x <= W; x += 16) ctx.lineTo(x, wy + Math.sin(x * .05 + S.tick * .12) * 3); ctx.stroke(); ctx.restore();
  },
  targets() { const t = this.notes.filter(n => !n.got).map(n => [n.x, n.y]); if (this.got >= this.goal) t.push([this.door.x + 25, this.door.y + 30]); return t; },
  progress() { return 'Code ' + this.notes.map(n => n.got ? n.n : '_').join('-') + (this.got >= this.goal ? ' · exit open!' : ''); },
  done() { return this.got >= this.goal && live().some(pl => overlap(pl, this.door)); }
},
{ // 6: boss
  subject: 'Boss Battle', teacher: 'The Whole School', room: 'Period 6 · Dean\'s Office', title: 'Thesis Madness', time: 150,
  brief() {
    return ['A giant Dean Vilchez blocks the exit. Nobody graduates until their thesis is approved!',
      'Grab books, erasers and apples (carry up to 3) and throw with ' + (two() ? 'E (P1) or Enter (P2)' : 'E') + '. Face him and your throw aims itself.',
      'He throws slips, stomps shockwaves, charges, rains pop quizzes, blasts his megaphone, swings a ruler and calls hall monitors. Jump on monitors to stop them.',
      hard() ? 'Difficult: at half health he enters PHASE 2 and fires a red-pen laser. Platforms block it!' : 'Each hit costs a heart. Cookies give one back.'];
  },
  init() {
    const hp = (two() ? 64 : 48) + (hard() ? (two() ? 12 : 10) : 0);
    this.b = { x: 790, hp, max: hp, face: -1, st: 'walk', t: 0, tx: 700, atk: 150, flash: 0, dead: 0, p2: false, last: '', monCD: 360 };
    this.items = []; this.shots = []; this.foes = []; this.waves = []; this.rain = []; this.mons = []; this.laser = null; this.cookie = null; this.ct = 600;
    for (let i = 0; i < 5; i++) this.spawnItem();
  },
  hitbox() { const b = this.b; return { x: b.x - 38, y: FLOOR - 228, w: 76, h: 228 }; },
  fast() { return this.b.p2 ? 1.5 : this.b.hp <= this.b.max / 2 ? 1.2 : 1; },
  spawnItem() {
    const used = this.items.map(i => i.x + ',' + i.y);
    const s = pickSpots(1, q => q.lvl < FLOOR && !used.includes(q.x + ',' + q.y))[0]; if (!s) return;
    this.items.push({ ...s, k: ['book', 'eraser', 'apple'][ri(0, 2)], ph: rand(0, 6) });
  },
  spawnMons(n) {
    n = Math.min(n, (this.b.p2 ? 3 : 2) - this.mons.length); if (n <= 0) return;
    const plats = shuffle(PLAT.filter(p => p.k !== 'floor' && p.k !== 'top' && !p.gone && !this.mons.some(m => m.plat === p) &&
      !live().some(pl => Math.abs(pl.x + pl.w / 2 - (p.x + p.w / 2)) < 110 && Math.abs(pl.y + pl.h - p.y) < 30)));
    for (const p of plats.slice(0, n)) {
      this.mons.push({ plat: p, x: p.x + p.w / 2 - 10, w: 20, h: 34, vx: Math.random() < .5 ? -1.1 : 1.1, look: { ...NPC_LOOKS[ri(0, NPC_LOOKS.length - 1)], shirt: '#f28c28', pack: '#ffffff' } });
      burst(p.x + p.w / 2, p.y - 20, '#f28c28', 10, 3);
    }
    banner('Hall monitors! Jump on their heads to stop them.', '#c0661a');
  },
  monBox(m) { return { x: m.x, y: m.plat.y - m.h, w: m.w, h: m.h }; },
  hitPlayer(pl, kx) {
    if (pl.inv > 0 || S.state !== 'play') return;
    S.hearts--; S.ps.lost++; hurt(pl, 40, kx); pl.inv = 120; shake(10);
    if (S.hearts <= 0) { endPeriod('Dean Vilchez sent your thesis back for revisions!', false); return; }
    banner((two() ? nameOf(pl) + ' got' : 'You got') + ' hit! −1 heart');
  },
  pickAttack() {
    const b = this.b, opts = ['throw', 'throw', 'stomp', 'rain', 'shout'];
    if (live().some(p => p.y + p.h > FLOOR - 60)) opts.push('charge');
    if (this.mons.length < (b.p2 ? 3 : 2) && b.monCD <= 0) opts.push('monitors', 'monitors');
    if (live().some(p => Math.abs(p.x + p.w / 2 - b.x) < 170 && p.y + p.h > FLOOR - 230)) opts.push('ruler', 'ruler', 'ruler');
    if (b.p2) opts.push('laser', 'laser');
    const pool = opts.filter(o => o !== b.last);
    return pool[ri(0, pool.length - 1)];
  },
  toWalk() { const b = this.b; b.st = 'walk'; b.t = 0; b.atk = Math.round(rand(70, 115) / this.fast()); },
  update() {
    const b = this.b;
    if (b.flash > 0) b.flash--;
    if (b.monCD > 0) b.monCD--;
    if (b.dead) { b.dead++; return; }
    const tgt = nearest(b.x, FLOOR - 120), fast = this.fast();
    if (hard() && !b.p2 && b.st !== 'transform' && b.hp <= b.max / 2) { b.st = 'transform'; b.t = 0; this.laser = null; this.foes = []; banner('PHASE 2! Dean Vilchez loosens his tie!'); shake(14); sfx.stomp(); }
    if (!hard() && !b.rage && b.hp <= b.max / 2) { b.rage = true; banner('Dean Vilchez is getting serious!'); shake(8); sfx.stomp(); }
    b.t++;
    switch (b.st) {
      case 'walk':
        if (tgt) b.face = Math.sign(tgt.x - b.x) || b.face;
        if (Math.abs(b.tx - b.x) < 6) b.tx = rand(b.p2 ? 140 : 480, 880);
        b.x += Math.sign(b.tx - b.x) * 1.2 * fast;
        if (--b.atk <= 0) { b.st = this.pickAttack(); b.last = b.st; b.t = 0; if (tgt && ['charge', 'ruler', 'laser', 'throw'].includes(b.st)) b.face = Math.sign(tgt.x - b.x) || -1; }
        break;
      case 'throw':
        if (b.t === 34) {
          const n = b.p2 ? 3 : b.hp <= b.max / 2 ? 2 : 1;
          for (let i = 0; i < n; i++) {
            const p = tgt || PL[0], T = 46 + i * 10, sx = b.x + b.face * 20, sy = FLOOR - 250;
            const tx = p.x + p.w / 2 + (i - (n - 1) / 2) * 60, ty = p.y + 20;
            this.foes.push({ x: sx, y: sy, vx: (tx - sx) / T, vy: (ty - sy) / T - 0.5 * .25 * T, k: Math.random() < .5 ? 'slip' : 'stapler', r: 0 });
          }
          sfx.throw();
        }
        if (b.t > 60) this.toWalk();
        break;
      case 'stomp':
        if (b.t === 30 || (b.p2 && b.t === 58)) { shake(12); sfx.stomp(); for (const dir of [-1, 1]) this.waves.push({ x: b.x + dir * 40, dir, sp: 5.5 * fast }); burst(b.x, FLOOR - 4, '#9fa7b5', 18, 4); }
        if (b.t > (b.p2 ? 80 : 55)) this.toWalk();
        break;
      case 'charge':
        if (b.t > 42) {
          b.x += b.face * 8.5 * fast;
          if (b.x < 70 || b.x > 890) { b.x = clamp(b.x, 70, 890); b.st = 'dizzy'; b.t = 0; shake(10); sfx.stomp(); banner('He crashed! Hits count double while he\'s dizzy!', GREEN); }
        }
        break;
      case 'dizzy': if (b.t > (b.p2 ? 80 : 110)) this.toWalk(); break;
      case 'rain':
        if (b.t === 30) { const n = b.p2 ? 10 : 6; for (let i = 0; i < n; i++) this.rain.push({ x: rand(30, 930), y: -20, t: -55 - i * 7, rot: 0 }); sfx.throw(); }
        if (b.t > 70) this.toWalk();
        break;
      case 'shout':
        if (b.t > 26 && b.t < 140) for (const pl of live()) { const dir = Math.sign(pl.x + pl.w / 2 - b.x) || 1; pl.x = clamp(pl.x + dir * 2.3 * fast, 0, W - pl.w); }
        if (b.t > 26 && b.t < 140 && b.t % 14 === 0) tone(300, .1, 'sawtooth', .03, -80);
        if (b.t > 150) this.toWalk();
        break;
      case 'monitors':
        if (b.t === 30) { this.spawnMons(b.p2 ? 3 : 2); b.monCD = 660; }
        if (b.t > 50) this.toWalk();
        break;
      case 'ruler':
        if (b.t === 26) tone(500, .15, 'triangle', .05, -300);
        if (b.t >= 26 && b.t <= 36) { const box = { x: b.face > 0 ? b.x : b.x - 190, y: FLOOR - 150, w: 190, h: 130 }; for (const pl of live()) if (overlap(pl, box)) this.hitPlayer(pl, b.face * 8); }
        if (b.t > 52) this.toWalk();
        break;
      case 'laser': {
        const p = clamp((b.t - 40) / 130, 0, 1);
        const a = b.face > 0 ? -0.8 + p * 1.3 : Math.PI + 0.8 - p * 1.3;
        this.laser = { ox: b.x + b.face * 18, oy: FLOOR - 205, a, half: 0.035, len: 1100, live: b.t > 40 };
        if (this.laser.live) {
          if (b.t % 6 === 0) tone(900, .05, 'square', .02);
          for (const pl of live()) if (seen(this.laser, pl.x + pl.w / 2, pl.y + 8) || seen(this.laser, pl.x + pl.w / 2, pl.y + 30)) this.hitPlayer(pl, b.face * 5);
        }
        if (b.t > 175) { this.laser = null; this.toWalk(); }
        break;
      }
      case 'transform':
        if (b.t % 6 === 0) burst(b.x + rand(-40, 40), FLOOR - rand(40, 220), MARGIN, 4, 3);
        if (b.t > 100) { b.p2 = true; this.toWalk(); b.monCD = 0; this.spawnMons(2); }
        break;
    }
    if (S.state !== 'play') return;
    const hb = this.hitbox();
    for (const pl of live()) if (overlap(pl, hb) && b.st !== 'dizzy') this.hitPlayer(pl, pl.x < b.x ? -7 : 7);
    if (S.state !== 'play') return;
    for (const w of this.waves) {
      w.x += w.dir * w.sp; if (w.x < -30 || w.x > W + 30) w.dead = true;
      for (const pl of live()) if (pl.y + pl.h > FLOOR - 4 && Math.abs(pl.x + pl.w / 2 - w.x) < 18) this.hitPlayer(pl, w.dir * 6);
    }
    this.waves = this.waves.filter(w => !w.dead);
    for (const f of this.foes) {
      f.vy += .25; f.x += f.vx; f.y += f.vy; f.r += .25;
      const pl = live().find(p => overlap(p, boxAt(f.x, f.y, 11)));
      if (pl) { f.dead = true; this.hitPlayer(pl, f.vx > 0 ? 5 : -5); }
      if (f.y > FLOOR || f.x < -30 || f.x > W + 30) f.dead = true;
    }
    this.foes = this.foes.filter(f => !f.dead);
    for (const r of this.rain) {
      if (r.t < 0) { r.t++; continue; }
      r.y += 7.5; r.rot += .2;
      const pl = live().find(p => overlap(p, boxAt(r.x, r.y, 11)));
      if (pl) { r.dead = true; this.hitPlayer(pl, 0); }
      else if (blocked(r.x, r.y + 10)) { r.dead = true; burst(r.x, r.y, '#fff', 5, 2); }
    }
    this.rain = this.rain.filter(r => !r.dead);
    for (const m of this.mons) {
      const p = m.plat;
      if (p.gone) { m.dead = true; continue; }
      m.x += m.vx * fast;
      if (m.x < p.x + 2 || m.x + m.w > p.x + p.w - 2) { m.vx *= -1; m.x = clamp(m.x, p.x + 2, p.x + p.w - 2 - m.w); }
      const box = this.monBox(m);
      for (const pl of live()) {
        if (!overlap(pl, box) || (pl.ch === 2 && pl.pwT > 0)) continue;
        if (pl.py + pl.h <= box.y + 10) { m.dead = true; pl.vy = -8.5; pl.onGround = false; burst(m.x + 10, box.y, '#f28c28', 14, 3); award(pl, 100, m.x + 10, box.y - 10); unlock('stomp'); sfx.hit(); break; }
        this.hitPlayer(pl, pl.x < m.x ? -6 : 6);
      }
    }
    this.mons = this.mons.filter(m => !m.dead);
    if (S.state !== 'play') return;
    // pick up and throw
    for (const it of this.items) {
      const pl = live().find(p => p.ammo.length < 3 && overlap(p, boxAt(it.x, it.y, 13)));
      if (pl) { it.dead = true; pl.ammo.push(it.k); sfx.get(); pop(it.x, it.y - 12, 'Ammo ' + pl.ammo.length + '/3', two() ? P_TXT[pl.id] : INK); }
    }
    this.items = this.items.filter(i => !i.dead);
    while (this.items.length < 5) { const n = this.items.length; this.spawnItem(); if (this.items.length === n) break; }
    for (const pl of live()) {
      if (!CTRL[pl.id].aq || !pl.ammo.length || pl.stun > 0) continue;
      const k = pl.ammo.shift(), sx = pl.x + pl.w / 2, sy = pl.y + 14;
      const hx = b.x, hy = FLOOR - 150, toward = (hx - sx) * pl.face > 0;
      let vx, vy, g;
      if (toward) { const d = Math.hypot(hx - sx, hy - sy) || 1; vx = (hx - sx) / d * 11; vy = (hy - sy) / d * 11; g = 0; }
      else { vx = pl.face * 10; vy = -2.5; g = .2; }
      this.shots.push({ x: sx, y: sy, vx, vy, g, k, r: 0, pl }); sfx.throw();
    }
    for (const s of this.shots) {
      s.vy += s.g; s.x += s.vx; s.y += s.vy; s.r += .3;
      const sb = boxAt(s.x, s.y, 9);
      const m = this.mons.find(q => !q.dead && overlap(sb, this.monBox(q)));
      if (m) { m.dead = true; s.dead = true; burst(m.x + 10, m.plat.y - 20, '#f28c28', 12, 3); award(s.pl, 60, m.x + 10, m.plat.y - 44); sfx.hit(); continue; }
      if (!b.dead && overlap(sb, hb)) {
        s.dead = true;
        if (b.st === 'transform') { pop(s.x, s.y - 14, 'Blocked!', GREY); continue; }
        const dizzy = b.st === 'dizzy'; if (dizzy) unlock('dizzy');
        const dmg = (s.k === 'book' ? 2 : 1) * (dizzy ? 2 : 1);
        b.hp = Math.max(0, b.hp - dmg); b.flash = 12; sfx.hit(); burst(s.x, s.y, '#fff', 10, 3); award(s.pl, 25 * dmg, s.x, s.y - 16, '−' + dmg + ' HP');
        if (b.hp <= 0) {
          b.dead = 1; b.st = 'down'; sfx.win(); shake(14); banner('DEAN VILCHEZ GIVES UP!', GREEN);
          for (const p of live()) award(p, 250, p.x + 11, p.y - 20);
          this.foes = []; this.waves = []; this.rain = []; this.mons = []; this.laser = null; this.shots.forEach(q => { q.dead = true; }); break;
        }
      }
      if (s.x < -30 || s.x > W + 30 || s.y > FLOOR || s.y < -40) s.dead = true;
    }
    this.shots = this.shots.filter(s => !s.dead);
    this.mons = this.mons.filter(m => !m.dead);
    // cookie heals
    if (!this.cookie && S.hearts < S.maxH && --this.ct <= 0) { const s = pickSpots(1, q => q.lvl < FLOOR)[0]; if (s) this.cookie = s; this.ct = 780; }
    if (this.cookie) { const pl = touchAny(this.cookie.x, this.cookie.y, 14); if (pl) { S.hearts = Math.min(S.maxH, S.hearts + 1); sfx.win(); pop(this.cookie.x, this.cookie.y - 14, '+1 heart', MARGIN); this.cookie = null; } }
  },
  onDog(pl) { if (!pl.ammo.length) return null; pl.ammo.pop(); return 'The dog snatched ' + (two() ? nameOf(pl) + '\'s' : 'your') + ' ammo!'; },
  bubble(s, x, y) { // speech bubble, wraps to two lines
    ctx.save(); ctx.font = '17px ' + FD;
    let lines = splitLines(s, 400);
    if (lines.length > 2) { const words = s.split(' '), h = Math.ceil(words.length / 2); lines = [words.slice(0, h).join(' '), words.slice(h).join(' ')]; }
    const w = Math.min(600, Math.max(...lines.map(l => ctx.measureText(l).width)) + 30), hgt = lines.length * 22 + 12, bx = clamp(x - w / 2, 8, W - w - 8), by = y - hgt + 10;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(bx, by, w, hgt, 10, true);
    lines.forEach((l, i) => fitText(l, bx + w / 2, by + 18 + i * 22, w - 18, 17, FD, MARGIN, 'center', 'middle'));
    ctx.restore();
  },
  draw() {
    const b = this.b;
    for (const it of this.items) drawAmmo(it.k, it.x, it.y + Math.sin(S.tick * .08 + it.ph) * 3);
    if (this.cookie) drawCookie(this.cookie.x, this.cookie.y + Math.sin(S.tick * .1) * 3);
    for (const w of this.waves) { ctx.save(); ctx.strokeStyle = '#9fa7b5'; ctx.fillStyle = 'rgba(159,167,181,.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(w.x - 16, FLOOR); ctx.quadraticCurveTo(w.x, FLOOR - 34, w.x + 16, FLOOR); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    if (b.p2 && !b.dead) { const g = ctx.createRadialGradient(b.x, FLOOR - 120, 20, b.x, FLOOR - 120, 170); g.addColorStop(0, 'rgba(224,82,90,.35)'); g.addColorStop(1, 'rgba(224,82,90,0)'); ctx.fillStyle = g; ctx.fillRect(b.x - 170, FLOOR - 290, 340, 290); }
    if (b.st === 'transform') { ctx.save(); ctx.globalAlpha = .25 + .2 * Math.sin(S.tick * .5); ctx.fillStyle = MARGIN; circ(b.x, FLOOR - 120, 140 + Math.sin(S.tick * .3) * 10); ctx.restore(); }
    if (this.laser) {
      const L = this.laser, [x1, y1] = rayEnd(L.ox, L.oy, L.a, L.len);
      ctx.save();
      if (L.live) { ctx.strokeStyle = 'rgba(224,82,90,.3)'; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(L.ox, L.oy); ctx.lineTo(x1, y1); ctx.stroke(); ctx.strokeStyle = MARGIN; ctx.lineWidth = 5; }
      else { ctx.strokeStyle = 'rgba(224,82,90,.7)'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); }
      ctx.beginPath(); ctx.moveTo(L.ox, L.oy); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
    }
    for (const m of this.mons) {
      drawKid(m.x + 10, m.plat.y, { ...m.look, face: Math.sign(m.vx) || 1, moving: true, t: S.tick });
      ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(m.x + 4, m.plat.y - 28); ctx.lineTo(m.x + 16, m.plat.y - 14); ctx.stroke(); ctx.restore();
    }
    // boss
    if (!(b.flash > 0 && S.tick % 4 < 2 && !OPT.calm)) {
      ctx.save();
      if (b.dead) { ctx.translate(b.x, FLOOR); ctx.rotate(Math.min(1.45, b.dead * .03) * -b.face); ctx.translate(-b.x, -FLOOR); }
      const crouch = b.st === 'stomp' && b.t < 30 ? 1 - Math.sin(b.t / 30 * Math.PI) * .08 : 1;
      ctx.translate(b.x, FLOOR); ctx.scale(1, crouch); ctx.translate(-b.x, -FLOOR);
      drawAdult(b.x, FLOOR, b.face, S.tick, b.st === 'walk' || (b.st === 'charge' && b.t > 42), { scale: 3, angry: b.p2 || b.st === 'charge', brows: true, armUp: (b.st === 'throw' && b.t < 34) || (b.st === 'rain' && b.t < 30) || b.st === 'transform' });
      ctx.restore();
      if (b.p2 && !b.dead) { ctx.fillStyle = '#ff3b3b'; circ(b.x + b.face * 15, FLOOR - 204, 4); }
      if ((b.st === 'charge' && b.t <= 42) || (b.st === 'ruler' && b.t < 26) || (b.st === 'laser' && b.t <= 40)) text('!', b.x, FLOOR - 250, 40, FD, MARGIN, 'center');
      if (b.st === 'dizzy') for (let i = 0; i < 3; i++) { const a = S.tick * .12 + i * 2.1; text('★', b.x + Math.cos(a) * 30, FLOOR - 236 + Math.sin(a) * 8, 20, FH, PENCIL, 'center'); }
      if (b.st === 'rain' && b.t < 45) this.bubble('POP QUIZ!', b.x, FLOOR - 262);
      if (b.st === 'shout') {
        const mx = b.x + b.face * 40, my = FLOOR - 172;
        ctx.save(); ctx.fillStyle = '#e4473f'; ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx - b.face * 8, my - 6); ctx.lineTo(mx + b.face * 22, my - 16); ctx.lineTo(mx + b.face * 22, my + 16); ctx.lineTo(mx - b.face * 8, my + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (b.t > 26) { ctx.strokeStyle = 'rgba(31,42,68,.45)'; ctx.lineWidth = 3; for (let k = 0; k < 3; k++) { const r = (b.t * 5 + k * 50) % 150 + 30; ctx.beginPath(); ctx.arc(b.x, my, r, -0.7, 0.7); ctx.stroke(); ctx.beginPath(); ctx.arc(b.x, my, r, Math.PI - 0.7, Math.PI + 0.7); ctx.stroke(); } }
        ctx.restore();
        this.bubble('NO RUNNING IN THE HALLS!', b.x, FLOOR - 262);
      }
      if (b.st === 'ruler') {
        ctx.save(); ctx.fillStyle = '#f2d58a'; ctx.strokeStyle = INK; ctx.lineWidth = 2;
        if (b.t < 26) rr(b.x + b.face * 30 - 7, FLOOR - 340, 14, 120, 3, true);
        else { const x0 = b.face > 0 ? b.x : b.x - 190; rr(x0, FLOOR - 102, 190, 16, 3, true); ctx.lineWidth = 1; for (let i = 10; i < 190; i += 12) { ctx.beginPath(); ctx.moveTo(x0 + i, FLOOR - 102); ctx.lineTo(x0 + i, FLOOR - 95); ctx.stroke(); } }
        ctx.restore();
      }
    }
    for (const r of this.rain) {
      if (r.t < 0) { if (r.t > -45 && S.tick % 10 < 6) { ctx.fillStyle = MARGIN; ctx.beginPath(); ctx.moveTo(r.x - 9, 4); ctx.lineTo(r.x + 9, 4); ctx.lineTo(r.x, 18); ctx.closePath(); ctx.fill(); } continue; }
      drawPage(r.x, r.y, r.rot); text('F', r.x + 1, r.y + 5, 12, FD, MARGIN, 'center');
    }
    for (const f of this.foes) { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.r); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; if (f.k === 'slip') { ctx.fillStyle = '#f6a5c0'; ctx.fillRect(-9, -6, 18, 12); ctx.strokeRect(-9, -6, 18, 12); ctx.fillStyle = MARGIN; ctx.fillRect(-6, -2, 12, 2); } else { ctx.fillStyle = '#55607a'; rr(-10, -4, 20, 8, 2, true); ctx.fillStyle = '#9fa7b5'; rr(-10, -8, 16, 4, 2, true); } ctx.restore(); }
    for (const s of this.shots) drawAmmo(s.k, s.x, s.y, .9, s.r);
  },
  hud() {
    const b = this.b, x = 250, y = 66, w = 460;
    ctx.save(); ctx.fillStyle = 'rgba(247,249,252,.95)'; ctx.strokeStyle = b.p2 ? MARGIN : INK; ctx.lineWidth = b.p2 ? 3 : 2; rr(x, y, w, 34, 8, true);
    fitText(b.p2 ? 'VILCHEZ · PHASE 2' : 'DEAN VILCHEZ', x + 12, y + 23, 150, 15, FD, b.p2 ? MARGIN : INK);
    const bx = x + 170, bw = w - 182;
    ctx.fillStyle = '#e3e7ef'; rr(bx, y + 9, bw, 16, 6);
    const f = b.hp / b.max; ctx.fillStyle = b.p2 ? '#b8323a' : MARGIN; if (f > 0) rr(bx, y + 9, Math.max(8, bw * f), 16, 6);
    if (hard() && !b.p2) { ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx + bw / 2, y + 6); ctx.lineTo(bx + bw / 2, y + 28); ctx.stroke(); }
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx + 6, y + 9); ctx.arcTo(bx + bw, y + 9, bx + bw, y + 25, 6); ctx.arcTo(bx + bw, y + 25, bx, y + 25, 6); ctx.arcTo(bx, y + 25, bx, y + 9, 6); ctx.arcTo(bx, y + 9, bx + bw, y + 9, 6); ctx.closePath(); ctx.stroke();
    fitText(b.hp + ' / ' + b.max, bx + bw / 2, y + 22, bw - 10, 13, FD, '#fff', 'center');
    ctx.restore();
  },
  targets() { const t = this.items.map(i => [i.x, i.y]); if (this.cookie) t.push([this.cookie.x, this.cookie.y]); return t; },
  progress() { return 'Boss HP ' + this.b.hp + ' / ' + this.b.max; },
  done() { return this.b.dead > 40; }
}
];

function blocked(x, y) { if (y >= FLOOR) return true; for (const p of PLAT) if (p.k !== 'floor' && !p.gone && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + PT) return true; return false; }
function castCone(c, rays = 34) {
  const pts = [[c.ox, c.oy]];
  for (let i = 0; i <= rays; i++) {
    const a = c.a - c.half + 2 * c.half * i / rays, ca = Math.cos(a), sa = Math.sin(a); let d = c.len;
    for (let s = 10; s <= c.len; s += 6) { const x = c.ox + ca * s, y = c.oy + sa * s; if (x < 0 || x > W || blocked(x, y)) { d = s; break; } }
    pts.push([c.ox + ca * d, c.oy + sa * d]);
  }
  return pts;
}
function rayEnd(ox, oy, a, len) {
  const ca = Math.cos(a), sa = Math.sin(a);
  for (let s = 10; s <= len; s += 6) { const x = ox + ca * s, y = oy + sa * s; if (x < 0 || x > W || y < 0 || blocked(x, y)) return [x, y]; }
  return [ox + ca * len, oy + sa * len];
}
function seen(c, tx, ty) {
  const dx = tx - c.ox, dy = ty - c.oy, dist = Math.hypot(dx, dy);
  if (dist > c.len) return false;
  let da = Math.atan2(dy, dx) - c.a; da = Math.atan2(Math.sin(da), Math.cos(da));
  if (Math.abs(da) > c.half) return false;
  for (let s = 10; s < dist; s += 6) if (blocked(c.ox + dx / dist * s, c.oy + dy / dist * s)) return false;
  return true;
}

// ---------- flow ----------
const NP = PERIODS.length;
const LETTERS = ['A', 'B', 'C', 'D', 'F'], GP = { 'A+': 4.3, A: 4, B: 3, C: 2, D: 1, F: 0, INC: 0 };
const REMARK = { 'A+': 'Outstanding. Teacher\'s pet!', A: 'Excellent work, keep it up!', B: 'Solid effort.', C: 'Shows promise; needs focus.', D: 'See me after class.', F: 'Summer school beckons.', INC: 'Did not finish.' };
function gradeFor(i, ratio) {
  let idx = ratio >= .45 ? 0 : ratio >= .3 ? 1 : ratio >= .15 ? 2 : 3;
  idx += S.attempts[i] + (i === 3 ? S.catches : 0);
  if (idx > 4) idx = 4;
  return idx === 0 && ratio >= .6 && S.attempts[i] === 0 && !(i === 3 && S.catches) ? 'A+' : LETTERS[idx];
}
function goSelect() { setState('select'); S.cur = [0, 1]; S.pcur = [0, 1]; S.lock = [false, false]; S.selT = [30, 30]; S.lockT = [99, 99]; S.startT = 0; S.outfit = [0, 1].map(k => Math.min(OUTFIT_SAVE[k] || 0, outfitsOpen() - 1)); }
function tryLock(i) {
  if (S.lock[i]) { S.lock[i] = false; return; }
  const o = 1 - i;
  if (S.mode === 2 && S.lock[o] && S.cur[o] === S.cur[i]) { sfx.bad(); return; } // student already taken
  S.lock[i] = true; S.lockT[i] = 0; voice(S.cur[i], 'cheer');
}
function tapCard(i) {
  if (S.mode === 1) { if (S.cur[0] === i) tryLock(0); else { S.cur[0] = i; S.lock[0] = false; } return; }
  for (let p = 0; p < 2; p++) if (S.lock[p] && S.cur[p] === i) { S.lock[p] = false; return; }
  const p = S.lock[0] ? 1 : 0;
  if (S.lock[p]) return;
  S.cur[p] = i; tryLock(p);
}
function startGame() {
  PL = []; for (let i = 0; i < S.mode; i++) PL.push(makePlayer(i, S.cur[i]));
  PL.forEach((k, i) => { k.outfit = S.outfit[i] || 0; });
  const boss = S.plan === 'boss'; // Two-Player Boss (Level Select): final level only, five shared hearts
  const h = boss ? 5 : S.plan === 'duo' ? (hard() ? 4 : 5) : 3; // Two-Player Mode: the full day with shared hearts
  Object.assign(S, { maxH: h, hearts: h, score: 0, attempts: [0, 0, 0, 0, 0, 0], grades: [], catches: 0, revives: 0, cutDone: false, seen: {}, entered: {} });
  sfx.bell();
  if (S.plan === 'tut') TUT.start('levels');
  else if (boss) goIntro(NP - 1);
  else if (isSingle()) goIntro(S.levelPick);
  else { setState('story'); S.sp = 0; }
}
function startDay() { if (!tutDone && S.plan === 'story') TUT.start('story'); else startOpening(); } // first Story day starts in the tutorial room
function afterClear() {
  if (isSingle()) { setState('levels'); S.msel = S.plan === 'daily' ? 7 : S.levelPick + 1; return; }
  if (fullDay() && S.pi < NP - 1) goIntro(S.pi + 1); else finish();
}
const fullDay = () => S.plan === 'story' || S.plan === 'duo';
const retryCost = () => 500 * (S.revives + 1);
function revive() { S.score = Math.max(0, S.score - retryCost()); S.revives++; S.hearts = S.maxH; goIntro(S.pi); }
function goIntro(i) {
  if (fullDay()) reach(i);
  const rnd = Math.random; if (S.plan === 'daily') Math.random = mulberry(S.dailySeed + i * 7919); // the daily challenge gives everyone today's layout
  genLayout(); // a fresh random platform layout every time a period starts
  S.pi = i; FX = []; S.banner = null; S.mt = 0; S.freeze = 0; S.reveal = 0; qPick = -1; resetPlats(); resetDog();
  S.ps = { hits: 0, dog: 0, wrong: 0, foam: 0, food: 0, lost: 0 };
  const x0 = i === 4 ? 200 : 40;
  PL.forEach((pl, n) => { pl.out = false; placePlayer(pl, x0 + n * 40); });
  if (i === 3) S.catches = 0;
  PERIODS[i].init(); Math.random = rnd;
  S.total = Math.round(PERIODS[i].time * (hard() && i !== NP - 1 ? 0.85 : 1) * (OPT.relax ? 1.5 : 1) * (twist('clock') ? .8 : 1)) * 60; S.time = S.total;
  S.paused = false; releaseAll();
  if (i === NP - 1 && !S.cutDone) { S.cutDone = true; setState('cut'); S.cutT = 0; announce('The dean is here. Final boss: Dean Vilchez.'); }
  else if (i < NP - 1 && !S.seen[i]) { S.seen[i] = true; setState('lvcut'); S.cutT = 0; announce(LVCUT[i].name + ': ' + LVCUT[i].say); }
  else { setState('intro'); announce(PERIODS[i].title + '. ' + PERIODS[i].brief().join(' ')); }
  saveGame(); // story mode is saved at the start of every period
}
// ---------- save between periods (this browser) ----------
const SAVE_KEY = 'lbs-save';
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (!s || s.v !== 1 || s.mode !== 1 || !Array.isArray(s.chars) || s.chars.length !== s.mode || !(s.pi >= 0 && s.pi < NP) || !(s.hearts > 0)) return null;
    return s;
  } catch (e) { return null; }
}
let SAVED = loadSave();
function saveGame() {
  if (S.plan !== 'story') return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, mode: S.mode, diff: S.diff, chars: PL.map(p => p.ch), pts: PL.map(p => p.pts), pi: S.pi, hearts: S.hearts, score: S.score, attempts: S.attempts, grades: S.grades, revives: S.revives })); } catch (e) { /* storage blocked */ }
  SAVED = loadSave();
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* storage blocked */ } SAVED = null; }
function continueGame() {
  const s = SAVED; if (!s) return;
  S.mode = 1; S.plan = 'story'; S.diff = s.diff === 'hard' ? 'hard' : 'normal';
  PL = s.chars.map((c, i) => { const p = makePlayer(i, clamp(c | 0, 0, 3)); p.outfit = Math.min(OUTFIT_SAVE[p.ch] || 0, outfitsOpen() - 1); p.pts = +(s.pts && s.pts[i]) || 0; return p; });
  const at = Array.isArray(s.attempts) ? s.attempts : [];
  Object.assign(S, { maxH: 3, revives: s.revives | 0, cutDone: false, seen: {}, entered: {}, hearts: clamp(s.hearts | 0, 1, 3), score: +s.score || 0, attempts: PERIODS.map((_p, i) => +at[i] || 0),
    grades: Array.isArray(s.grades) ? s.grades.slice(0, NP).map(g => (g in GP ? g : undefined)) : [], catches: 0 });
  goIntro(s.pi);
}
function endPeriod(reason, loseHeart) { if (loseHeart) S.hearts--; S.attempts[S.pi]++; S.reason = reason; setState('fail'); sfx.fail(); announce(reason + (S.hearts > 0 ? '' : ' You are out of hearts.')); }
function clearPeriod() {
  const ratio = S.time / S.total, bonus = Math.round(Math.ceil(S.time / 60) * 10 * (hard() ? 1.25 : 1));
  S.score += bonus; S.bonus = bonus;
  S.grades[S.pi] = gradeFor(S.pi, ratio); setState('clear'); sfx.win();
  live().forEach((pl, n) => { burst(pl.x + 11, pl.y, PENCIL, 30, 5); voice(pl.ch, 'cheer', n * .2); });
  const i = S.pi, ps = S.ps;
  if (S.plan === 'daily') { const k = todayKey(); S.dailyNew = S.score > (DAILY[k] || 0); if (S.dailyNew) { DAILY[k] = S.score; try { localStorage.setItem('lbs-daily', JSON.stringify(DAILY)); } catch (e) { /* storage blocked */ } } }
  if (S.mode === 1 && S.plan !== 'daily' && (!LVBEST[i] || GP[S.grades[i]] > GP[LVBEST[i]])) { LVBEST[i] = S.grades[i]; try { localStorage.setItem('lbs-grades', JSON.stringify(LVBEST)); } catch (e) { /* storage blocked */ } }
  unlock('first');
  if (S.grades[i] === 'A+') unlock('aplus');
  if (i === 0 && !ps.wrong) unlock('quiz');
  if (i === 1 && !ps.foam) unlock('chem');
  if (i === 2 && !ps.food) unlock('lunch');
  if (i === 3 && !S.catches) unlock('ghost');
  if (i === 4 && !ps.hits) unlock('dry');
  if (i === NP - 1) { unlock('boss'); if (!ps.lost) unlock('flawless'); if (hard()) unlock('hard'); if (two()) unlock('team'); }
  announce('Period cleared. ' + PERIODS[i].subject + ' grade: ' + S.grades[i] + '.');
  if (hard() && !ps.dog) unlock('pup');
}
function finish() {
  let sum = 0; for (let i = 0; i < NP; i++) sum += GP[S.grades[i] || 'INC'];
  S.gpa = S.plan === 'boss' ? GP[S.grades[NP - 1] || 'INC'] : sum / NP; S.newBest = S.score > bestOf(board()); setState('report');
  clearSave();
  if (!two() && S.grades.filter(Boolean).length === NP && S.gpa >= 3.5) unlock('honor');
}
function afterReport() {
  if (S.plan === 'boss') { // boss practice keeps a quiet best score and goes back to Level Select
    if (S.score > 0) { SCORES.b.push({ name: PL.map(nameOf).join(' & '), score: S.score, diff: S.diff }); SCORES.b.sort((p, q) => q.score - p.score); SCORES.b.splice(10); saveScores(); }
    setState('levels'); S.msel = 8; return;
  }
  if (qualifies(S.mode, S.score)) openName(); else showScores(S.mode, -1);
}

// ---------- menus and buttons ----------
let UI = [];
function menuItems() {
  if (S.confirm) return ['no', 'yes'];
  if (S.state === 'title') return SAVED ? ['cont', 'p1', 'p2', 'levels', 'scores', 'full', 'stickers', 'howto', 'opts'] : ['p1', 'p2', 'levels', 'scores', 'full', 'stickers', 'howto', 'opts'];
  if (S.state === 'levels') return ['lv0', 'lv1', 'lv2', 'lv3', 'lv4', 'lv5', 'lv6', 'lv7', 'lv8', 'back'];
  if (S.state === 'diff') return ['normal', 'hard', 'diffBack'];
  if (S.state === 'stickers') return ['back'];
  if (S.state === 'play' && S.paused) return ['resume', 'opts', 'howto', 'full', 'quit'];
  if (S.state === 'report') return ['continue'];
  if (S.state === 'scores') return ['back'];
  return null;
}
function act(id) {
  sfx.click(); confirmQ = false; clearQ();
  switch (id) {
    case 'p1': S.plan = 'story'; S.mode = 1; setState('diff'); S.msel = hard() ? 1 : 0; break;
    case 'p2': S.plan = 'duo'; S.mode = 2; S.fromLevels = false; setState('diff'); S.msel = hard() ? 1 : 0; break;
    case 'skipOpening': if (S.state === 'opening') goIntro(0); break;
    case 'skipLvcut': if (S.state === 'lvcut') setState('intro'); break;
    case 'skipClosing': if (S.state === 'closing') afterReport(); break;
    case 'levels': setState('levels'); break;
    case 'tutSkip': if (S.state === 'tut') TUT.finish(); break;
    case 'skipOutro': if (S.state === 'outro') clearPeriod(); break;
    case 'normal': case 'hard': S.diff = id; goSelect(); break;
    case 'diffBack': if (fullDay()) { setState('title'); S.msel = S.plan === 'duo' ? menuItems().indexOf('p2') : 0; } else { setState('levels'); S.msel = S.plan === 'boss' ? 8 : S.levelPick + 1; } break;
    case 'cont': continueGame(); break;
    case 'stickers': setState('stickers'); break;
    case 'howto': openHow(); break;
    case 'opts': openOpts(); break;
    case 'full': toggleFullscreen(); break;
    case 'skipCut': if (S.state === 'cut') setState('intro'); break;
    case 'report': if (isSingle()) { setState('levels'); S.msel = S.plan === 'daily' ? 7 : S.levelPick + 1; } else finish(); break;
    default:
      if (/^lv\d$/.test(id)) pickLevel(+id.slice(2));
      else if (/^tile\d$/.test(id)) tapCard(+id.slice(4));
      else if (/^of[LR][01]$/.test(id)) { const k = +id[3]; if (!S.lock[k]) cycleOutfit(k, id[2] === 'L' ? -1 : 1); }
      break;
    case 'scores': showScores(S.mode, -1); break;
    case 'resume': S.paused = false; break;
    case 'pause': if (S.state === 'play') { S.paused = true; S.msel = 0; } break;
    case 'quit': S.confirm = true; S.msel = 0; break;
    case 'no': S.confirm = false; S.msel = 0; break;
    case 'yes': S.confirm = false; S.paused = false; setState('title'); break;
    case 'continue': if (S.state === 'report' && fullDay() && S.grades.filter(Boolean).length === NP) startClosing(); else afterReport(); break;
    case 'back': setState('title'); break;
    case 'tab1': S.scoreTab = 1; break;
    case 'tab2': S.scoreTab = 2; break;
    case 'selBack': if (S.plan === 'tut' || S.plan === 'daily') { setState('levels'); S.msel = S.plan === 'daily' ? 7 : 0; } else { setState('diff'); S.msel = hard() ? 1 : 0; } break;
    case 'storyBack': if (S.sp > 0) S.sp--; else { setState('select'); S.lock = [false, false]; S.startT = 0; } break;
    case 'storyNext': startDay(); break;
    case 'storySkip': startDay(); break;
    case 'go': confirmQ = true; break;
  }
}
function onBack() {
  if (S.confirm) { act('no'); return; }
  switch (S.state) {
    case 'select': act('selBack'); break;
    case 'story': act('storyBack'); break;
    case 'play': if (S.paused) act('resume'); else act('pause'); break;
    case 'intro': case 'clear': case 'fail': act('quit'); break;
    case 'report': act('continue'); break;
    case 'scores': case 'stickers': case 'levels': act('back'); break;
    case 'tut': act('tutSkip'); break;
    case 'outro': act('skipOutro'); break;
    case 'enter': setState('play'); break;
    case 'diff': act('diffBack'); break;
    case 'cut': act('skipCut'); break;
    case 'opening': act('skipOpening'); break;
    case 'lvcut': act('skipLvcut'); break;
    case 'closing': act('skipClosing'); break;
  }
}
function btn(id, x, y, w, h, label, o = {}) {
  UI.push({ id, x, y, w, h });
  const items = menuItems(), hov = S.hover === id, sel = (items && items[S.msel] === id) || hov;
  ctx.save();
  if (hov) { ctx.shadowColor = 'rgba(242,182,50,.9)'; ctx.shadowBlur = 18; }
  ctx.fillStyle = o.primary ? (hov ? '#ffcf4d' : PENCIL) : hov ? '#fff1b8' : o.on ? '#fff7d6' : '#fff'; ctx.strokeStyle = sel ? MARGIN : INK; ctx.lineWidth = sel ? 4 : 2;
  rr(x, y, w, h, Math.min(12, h / 3), true); ctx.shadowBlur = 0;
  if (sel) { ctx.fillStyle = MARGIN; ctx.beginPath(); ctx.moveTo(x - 16, y + h / 2 - 7); ctx.lineTo(x - 6, y + h / 2); ctx.lineTo(x - 16, y + h / 2 + 7); ctx.closePath(); ctx.fill(); }
  if (o.icon) { menuIcon(o.icon, x + 30, y + h / 2); fitText(label, x + w / 2 + 14, y + h / 2 + 1, w - 80, o.size || 20, o.font || FD, INK, 'center', 'middle'); }
  else fitText(label, x + w / 2, y + h / 2 + 1, w - 18, o.size || 20, o.font || FD, INK, 'center', 'middle');
  ctx.restore();
}

// ---------- update ----------
function update() {
  if (modalOpen()) { clearQ(); confirmQ = false; return; }
  S.tick++; S.stT++;
  if (S.shake > 0) S.shake *= 0.85; if (S.shake < .3) S.shake = 0;
  if (S.banner && --S.banner.life <= 0) S.banner = null;
  if (S.toasts.length && --S.toasts[0].life <= 0) S.toasts.shift();
  const want = songFor(); if (MUS.cur !== want) setSong(want);
  for (const f of FX) { f.life--; if (f.kind === 'p') { f.x += f.vx; f.y += f.vy; f.vy += .18; } else f.y += f.vy; }
  FX = FX.filter(f => f.life > 0);
  const conf = confirmQ; confirmQ = false;
  if (S.confirm) { clearQ(); return; }
  const go = (conf || anyJq()) && S.stT > 20;
  switch (S.state) {
    case 'select':
      for (let i = 0; i < S.mode; i++) {
        const c = CTRL[i];
        if (!S.lock[i]) { if (c.lq) S.cur[i] = (S.cur[i] + 3) % 4; if (c.rq) S.cur[i] = (S.cur[i] + 1) % 4; }
        if (c.jq || c.aq) tryLock(i);
        if (c.nq && !S.lock[i]) cycleOutfit(i, 1);
      }
      for (let i = 0; i < 2; i++) { if (S.cur[i] !== S.pcur[i]) { S.pcur[i] = S.cur[i]; S.selT[i] = 0; S.outfit[i] = Math.min(OUTFIT_SAVE[S.cur[i]] || 0, outfitsOpen() - 1); sfx.click(); } S.selT[i]++; S.lockT[i]++; }
      if (S.lock.slice(0, S.mode).every(Boolean)) { if (++S.startT > 50) startGame(); } else S.startT = 0;
      break;
    case 'story': if (go) act('storyNext'); break;
    case 'cut':
      S.cutT++;
      if (S.cutT === 150 || S.cutT === 190 || S.cutT === 230) { sfx.stomp(); shake(8); }
      if (S.cutT === 245) sfx.fail();
      if (go || S.cutT > 360) setState('intro');
      break;
    case 'intro': if (go) { sfx.bell(); if (!S.entered[S.pi]) { S.entered[S.pi] = true; setState('enter'); S.cutT = 0; } else setState('play'); } break;
    case 'enter': S.cutT++; entranceStep(); if (S.cutT > 132 || (go && S.stT > 10)) setState('play'); break;
    case 'play': playStep(); break;
    case 'clear': { const st = starsFor(S.grades[S.pi]); for (let k = 0; k < st; k++) if (S.stT === 14 + k * 12) tone(880 + k * 220, .15, 'triangle', .05); } if (go) afterClear(); break;
    case 'outro': S.cutT++; outroStep(); if (((conf || anyJq()) && S.stT > 60) || S.cutT > 400) clearPeriod(); break;
    case 'tut': TUT.update(); break;
    case 'opening': S.cutT++; openingStep(); if (go || S.cutT > 520) goIntro(0); break;
    case 'lvcut': S.cutT++; if (S.cutT === 160 && LVCUT[S.pi].fx === 'tomato') sfx.throw(); if (S.cutT === 152 && LVCUT[S.pi].fx === 'dark') sfx.bad(); if (S.cutT === 152 && LVCUT[S.pi].fx === 'water') sfx.splash(); if (go || S.cutT > 330) setState('intro'); break;
    case 'closing': S.cutT++; closingStep(); if (go || S.cutT > 600) afterReport(); break;
    case 'fail': if (go) { if (S.hearts > 0) goIntro(S.pi); else revive(); } break;
  }
  clearQ();
}
function playStep() {
  if (S.paused) return;
  const per = PERIODS[S.pi];
  if (per.quiz) { per.quizStep(); return; }
  if (S.freeze > 0) S.freeze--; else S.time--; // Caryl's power freezes the clock
  if (S.reveal > 0) S.reveal--;
  S.mt++;
  for (const pl of live()) updatePlayer(pl);
  updateDogs();
  if (S.state !== 'play') return;
  per.update();
  if (S.state !== 'play') return;
  if (per.done()) { if (S.pi === NP - 1) { setState('outro'); S.cutT = 0; announce('Dean Vilchez is defeated!'); } else clearPeriod(); }
  else if (S.time <= 0) endPeriod(S.pi === 5 ? 'The bell rang and Dean Vilchez is still standing.' : 'BRRRING! The bell rang before you finished.', true);
}

// ---------- render ----------
function note(x, y, w, h, rot = 0) {
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(31,42,68,.18)'; rr(-w / 2 + 6, -h / 2 + 8, w, h, 6);
  ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5; rr(-w / 2, -h / 2, w, h, 6, true);
  ctx.strokeStyle = RULE; ctx.lineWidth = 1; ctx.beginPath(); for (let yy = -h / 2 + 44; yy < h / 2 - 8; yy += 26) { ctx.moveTo(-w / 2 + 10, yy); ctx.lineTo(w / 2 - 10, yy); } ctx.stroke();
  ctx.strokeStyle = MARGIN; ctx.beginPath(); ctx.moveTo(-w / 2 + 36, -h / 2 + 4); ctx.lineTo(-w / 2 + 36, h / 2 - 4); ctx.stroke();
  ctx.fillStyle = 'rgba(242,236,214,.85)'; ctx.save(); ctx.rotate(-.05); ctx.fillRect(-45, -h / 2 - 10, 90, 22); ctx.restore();
  ctx.restore();
}
function cardRect(i) { return { x: 382 + (i % 2) * 104, y: 158 + Math.floor(i / 2) * 104, w: 96, h: 96 }; }

function drawHUD() {
  const p = PERIODS[S.pi];
  btn('pause', 12, 14, 44, 40, 'II', { size: 18 });
  ctx.save(); ctx.fillStyle = 'rgba(247,249,252,.94)'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(76, 10, 470, 48, 8, true);
  fitText(p.room.toUpperCase() + (hard() ? ' · DIFFICULT' : ''), 90, 28, 230, 11, FD, hard() ? MARGIN : GREY);
  const tw = fitText(p.title, 90, 50, 200, 19, FD, INK);
  const px = 90 + tw + 14; fitText(p.progress(), 534, 47, 534 - px, 21, FH, BLUE, 'right');
  const secs = Math.max(0, Math.ceil(S.time / 60));
  ctx.fillStyle = 'rgba(247,249,252,.94)'; rr(780, 10, 170, 48, 8, true);
  text(Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0'), 792, 44, 22, FD, S.freeze > 0 ? BLUE : secs <= 10 && (OPT.calm || S.tick % 30 < 15) ? MARGIN : INK);
  { const sp = S.maxH > 3 ? 16 : 22, x0 = 940 - (S.maxH - 1) * sp; for (let i = 0; i < S.maxH; i++) drawHeart(x0 + i * sp, 28, S.maxH > 3 ? 1 : 1.2, i < S.hearts); }
  fitText('Score ' + S.score, 940, 52, 80, 14, FH, '#55607a', 'right');
  ctx.restore();
}

function drawPlayers() {
  for (const pl of PL) {
    if (pl.out) continue;
    const offs = [0]; if (pl.x < pl.w) offs.push(W); if (pl.x + pl.w > W - pl.w) offs.push(-W); // show the wrap-around at the other edge
    for (const ox of offs) { ctx.save(); ctx.translate(ox, 0); drawPlayer(pl); ctx.restore(); }
  }
}
function drawPlayer(pl) {
  {
    const c = CH[pl.ch], inv = pl.inv > 0 && pl.dashT <= 0 && S.state === 'play', blink = inv && S.tick % 8 < 4 && !OPT.calm;
    if (OPT.hc) { ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(pl.x + pl.w / 2, pl.y + pl.h / 2 - 3, 20, 30, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    if (inv && OPT.calm) ctx.globalAlpha = .55;
    if (pl.ch === 2 && pl.pwT > 0) ctx.globalAlpha = .4;
    if (!blink) {
      drawKid(pl.x + pl.w / 2, pl.y + pl.h, { ...lookOf(pl), face: pl.face, t: S.tick, moving: Math.abs(pl.vx) > 0.5, air: !pl.onGround, glide: pl.gliding, board: pl.dashT > 0, hurt: pl.stun > 0 });
      if (S.pi === 1) { ctx.save(); ctx.translate(pl.x + pl.w / 2, pl.y + 26); ctx.scale(pl.face, 1); ctx.fillStyle = '#444'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(6, -3, 12, 6, 2, true); ctx.fillStyle = '#ffe66d'; rr(16, -4, 4, 8, 1.5, true); ctx.restore(); }
      if (pl.carry) drawFlask(pl.x + pl.w / 2, pl.y - 14, pl.carry);
    }
    if (pl.stun > 0) for (let i = 0; i < 3; i++) { const a = S.tick * .15 + i * 2.1; text('★', pl.x + pl.w / 2 + Math.cos(a) * 14, pl.y - 4 + Math.sin(a) * 4, 12, FH, PENCIL, 'center'); }
    let top = pl.y - (pl.carry ? 36 : 8);
    if (pl.ammo.length) { pl.ammo.forEach((k, i) => drawAmmo(k, pl.x + pl.w / 2 + (i - (pl.ammo.length - 1) / 2) * 16, top - 6, .55)); top -= 16; }
    if (two()) {
      const mx = pl.x + pl.w / 2, my = top - 8;
      ctx.save(); ctx.fillStyle = P_COL[pl.id]; ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
      rr(mx - 13, my - 14, 26, 15, 4, true);
      ctx.beginPath(); ctx.moveTo(mx - 4, my + 1); ctx.lineTo(mx + 4, my + 1); ctx.lineTo(mx, my + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      text('P' + (pl.id + 1), mx, my - 2, 11, FD, INK, 'center');
      ctx.restore();
    }
  }
}

function drawLogo(y, s = 1) {
  ctx.save(); ctx.translate(480, y); ctx.rotate(-.03); ctx.scale(s, s);
  text('LAST BELL', 0, 0, 58, FD, INK, 'center'); text('SCRAMBLE', 6, 50, 40, FD, MARGIN, 'center'); ctx.restore();
}
// ---------- opening scene: after the tutorial, before Period 1 ----------
const OPEN_SPOTS = [170, 240, 310, 380];
function startOpening() { S.seen[0] = true; FX = []; S.banner = null; S.cutT = 0; S.pi = 0; S.total = 0; S.flyPages = []; setLayout(DEFAULT_PLAT); resetPlats(); DOGS = []; setState('opening'); announce('Morning bell. Mr. Dela Cruz asks for your homework, and the pages fly everywhere.'); }
function openingStep() {
  const t = S.cutT;
  if (t === 130) sfx.bell();
  if (t === 300) { sfx.throw(); for (let i = 0; i < 14; i++) S.flyPages.push({ x: 700, y: 400, vx: rand(-6, 3), vy: rand(-9, -4), r: rand(0, 6), vr: rand(-.3, .3) }); }
  for (const p of S.flyPages) { p.vy += .18; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= .99; if (p.y > FLOOR - 8) { p.y = FLOOR - 8; p.vy *= -.3; p.vx *= .7; p.vr *= .5; } }
  if (t === 322) voice(PL[0].ch, 'hurt');
}
function drawOpening() {
  const t = S.cutT, B = PERIODS[NP - 1], order = [...new Set([...PL.map(p => p.ch), 0, 1, 2, 3])];
  if (t < 70) { ctx.fillStyle = 'rgba(255,196,120,' + (0.28 * (1 - t / 70)) + ')'; ctx.fillRect(0, 0, W, H); }
  order.forEach((ch, i) => {
    const k = clamp((t - i * 22) / 80, 0, 1), x = -40 + (OPEN_SPOTS[i] + 40) * (1 - Math.pow(1 - k, 2));
    const startled = t > 305 && t < 420, hop = startled && !OPT.calm ? Math.abs(Math.sin((t - 305 + i * 5) * .25)) * 10 : 0;
    drawKid(x, FLOOR - hop, { ...(PL[i] && PL[i].ch === ch ? lookOf(PL[i]) : CH[ch].look), scale: 1, t: S.tick + i * 7, moving: k > 0 && k < 1, air: hop > 3, wave: t > 440, hurt: startled });
  });
  const tk = clamp((t - 150) / 70, 0, 1), tx = W + 40 - (W + 40 - 720) * tk;
  drawAdult(tx, FLOOR, -1, S.tick, tk > 0 && tk < 1, { suit: '#8a5a2e', tie: PENCIL, hair: '#2d1a0e', prop: 'book', scale: 1.15 });
  if (t > 125 && t < 180) fitText('BRRRING!', 884, 168 + Math.sin(t * .8) * 2, 160, 22, FD, MARGIN, 'center');
  for (const p of S.flyPages) drawPage(p.x, p.y, p.r);
  if (t > 225 && t < 300) B.bubble('Good morning! Hand in your homework for the pop quiz.', 600, FLOOR - 112);
  if (t > 320 && t < 400) B.bubble(CH[PL[0].ch].name + ': My homework!', OPEN_SPOTS[0] + 60, FLOOR - 76);
  if (t > 385 && t < 470) B.bubble('Find every page before the bell!', 640, FLOOR - 112);
  if (t > 450) {
    const k = Math.min(1, (t - 450) / 20), y = 190;
    ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = INK; ctx.fillRect(0, y, W, 86);
    ctx.fillStyle = BLUE; ctx.fillRect(0, y, W, 6); ctx.fillRect(0, y + 80, W, 6);
    fitText('PERIOD 1 · COMPUTER LAB', 480 - (1 - k) * 200, y + 32, 600, 17, FD, PENCIL, 'center');
    fitText('HOMEWORK HUNT', 480 + (1 - k) * 200, y + 70, 800, 40, FD, '#fff', 'center');
    ctx.restore();
  }
  btn('skipOpening', 806, 488, 140, 38, 'Skip ▶', { size: 17 });
}

// ---------- title screen ----------
const MENU_ICON = { cont: 'play', p1: 'book', p2: 'duo', levels: 'grid', scores: 'trophy' };
function menuIcon(kind, x, y) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = 2;
  if (kind === 'play') { ctx.beginPath(); ctx.moveTo(-6, -9); ctx.lineTo(9, 0); ctx.lineTo(-6, 9); ctx.closePath(); ctx.fill(); }
  else if (kind === 'book') { ctx.fillStyle = '#fff'; rr(-12, -8, 12, 16, 2, true); rr(0, -8, 12, 16, 2, true); ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-3, -3); ctx.moveTo(3, -3); ctx.lineTo(8, -3); ctx.stroke(); }
  else if (kind === 'duo') { ctx.fillStyle = P_COL[0]; circ(-6, -4, 5, true); rr(-11, 2, 10, 8, 3, true); ctx.fillStyle = P_COL[1]; circ(6, -4, 5, true); rr(1, 2, 10, 8, 3, true); }
  else if (kind === 'grid') { ctx.fillStyle = '#fff'; for (const [a, b] of [[-10, -10], [1, -10], [-10, 1], [1, 1]]) rr(a, b, 9, 9, 2, true); }
  else { ctx.fillStyle = PENCIL; ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(9, -9); ctx.lineTo(6, 2); ctx.quadraticCurveTo(0, 6, -6, 2); ctx.closePath(); ctx.fill(); ctx.stroke(); rr(-2, 4, 4, 4, 1, true); rr(-6, 8, 12, 3, 1, true); }
  ctx.restore();
}
function drawBell(x, y, a) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = PENCIL; ctx.strokeStyle = INK; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-22, 22); ctx.quadraticCurveTo(-20, -18, 0, -20); ctx.quadraticCurveTo(20, -18, 22, 22); ctx.closePath(); ctx.fill(); ctx.stroke();
  rr(-26, 19, 52, 9, 4, true); ctx.fillStyle = INK; circ(0, -24, 5); circ(Math.sin(a * 3) * 6, 33, 6, true);
  ctx.restore();
}
function drawTitle() {
  const g = ctx.createRadialGradient(480, 100, 20, 480, 100, 760); g.addColorStop(0, 'rgba(242,182,50,.4)'); g.addColorStop(1, 'rgba(242,182,50,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(480, 100); ctx.rotate(OPT.calm ? 0 : S.tick * .002); ctx.fillStyle = 'rgba(242,182,50,.13)';
  for (let i = 0; i < 16; i++) { ctx.rotate(Math.PI / 8); if (i % 2) continue; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1250, -130); ctx.lineTo(1250, 130); ctx.closePath(); ctx.fill(); }
  ctx.restore();
  // students running and jumping along the floor
  CH.forEach((c, i) => {
    const span = W + 160, x = ((S.tick * (OPT.calm ? .7 : 1.4) + i * span / 4) % span) - 80;
    const ph = (S.tick * .05 + i * 1.7) % (Math.PI * 2), air = !OPT.calm && i % 2 === 0 && ph < Math.PI * .5, lift = air ? Math.sin(ph * 2) * 70 : 0;
    drawKid(x, FLOOR - lift, { ...c.look, scale: 1.5, t: S.tick + i * 9, moving: !air, air, glide: air && i === 2 });
  });
  const pt = S.tick % 840; if (pt < 420) drawPlane(-40 + pt * 2.5, 250 + Math.sin(pt * .05) * 26, 1);
  // logo
  const ring = OPT.calm ? 0 : Math.sin(S.tick * .25) * (S.tick % 200 < 70 ? .4 : .06);
  drawBell(222, 84, ring); drawBell(738, 84, -ring);
  ctx.save(); ctx.translate(480, 0);
  text('LAST BELL', 5, 110, 74, FD, 'rgba(31,42,68,.22)', 'center'); text('LAST BELL', 0, 105, 74, FD, INK, 'center');
  ctx.rotate(-.035); ctx.fillStyle = '#b8323a'; ctx.strokeStyle = INK; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-170, 126); ctx.lineTo(-150, 140); ctx.lineTo(-170, 154); ctx.lineTo(-140, 154); ctx.lineTo(-140, 126); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(170, 126); ctx.lineTo(150, 140); ctx.lineTo(170, 154); ctx.lineTo(140, 154); ctx.lineTo(140, 126); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = MARGIN; rr(-146, 118, 292, 44, 6, true);
  text('SCRAMBLE', 0, 151, 34, FD, '#fff', 'center');
  ctx.restore();
  // menu
  const items = menuItems().filter(id => !ICONS[id]);
  const labels = { p1: 'Story Mode', p2: 'Two-Player Mode', levels: 'Level Select', scores: 'High Scores',
    cont: SAVED ? 'Continue · Period ' + (SAVED.pi + 1) + ' · ' + (SAVED.diff === 'hard' ? 'Difficult' : 'Normal') : '' };
  const n = items.length, step = n > 4 ? 50 : 56, y0 = n > 4 ? 182 : 192;
  items.forEach((id, i) => btn(id, 300, y0 + i * step, 360, 44, labels[id], { primary: i === 0, size: 20, icon: MENU_ICON[id] }));
  iconBtn('full', 748, 12, 'full', isFull() ? 'Exit full screen (F)' : 'Full screen (F)'); iconBtn('stickers', 800, 12, 'star', 'Sticker Book'); iconBtn('howto', 852, 12, 'help', 'How to Play'); iconBtn('opts', 904, 12, 'gear', 'Options');
  drawTitleNotes();
}
function chipIcon(kind, x, y, col) {
  ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; circ(x, y, 13, true);
  if (kind === 'heart') drawHeart(x, y + 1, .95, true);
  else if (kind === 'star') { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3.4 : 8; ctx.lineTo(x + Math.cos(a) * r, y + 1 + Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); }
  else if (kind === 'clock') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.moveTo(x, y); ctx.lineTo(x, y - 5); ctx.moveTo(x, y); ctx.lineTo(x + 4, y); ctx.stroke(); }
  else text(kind, x, y + 1, 15, FD, '#fff', 'center', 'middle');
  ctx.restore();
}
function drawDiff() {
  fitText('PICK A DIFFICULTY', 480, 56, 700, 34, FD, INK, 'center');
  fitText(S.plan === 'duo' ? 'Two-Player Mode' : S.plan === 'boss' ? 'Two-Player Boss' : S.plan === 'level' ? PERIODS[S.levelPick].title : 'Story Mode', 480, 84, 500, 18, FH, '#55607a', 'center');
  const story = S.plan !== 'boss', duo = S.plan === 'duo';
  const cards = [
    { id: 'normal', title: 'NORMAL', sub: duo ? 'A relaxed day for two' : 'A relaxed school day', col: GREEN,
      chips: duo ? [['✓', 'No dogs'], ['heart', '5 shared hearts'], ['clock', 'Full clock'], ['star', 'Boss: 1 phase']] : story ? [['✓', 'No dogs'], ['clock', 'Full clock'], ['star', 'Boss: 1 phase']] : [['✓', 'No dogs'], ['heart', '5 shared hearts'], ['star', 'Boss: 1 phase']] },
    { id: 'hard', title: 'DIFFICULT', sub: duo ? 'For a brave duo' : 'For brave students', col: MARGIN,
      chips: duo ? [['!', '2 class dogs'], ['heart', '4 hearts · clock −15%'], ['star', 'Boss: 2 phases'], ['+', 'Points +25%']] : story ? [['!', '2 class dogs'], ['clock', 'Clock −15%'], ['star', 'Boss: 2 phases'], ['+', 'Points +25%']] : [['!', '2 class dogs'], ['star', 'Boss: 2 phases'], ['+', 'Points +25%']] }
  ];
  const items = menuItems();
  cards.forEach((c, i) => {
    const sel = items[S.msel] === c.id, lift = sel && !OPT.calm ? -4 + Math.sin(S.tick * .1) * 2 : 0;
    const x = 160 + i * 340, y = 108 + lift, w = 300, h = 318;
    UI.push({ id: c.id, x, y: 108, w, h });
    ctx.save(); if (sel) { ctx.shadowColor = 'rgba(31,42,68,.25)'; ctx.shadowBlur = 18; }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = sel ? c.col : INK; ctx.lineWidth = sel ? 5 : 2; rr(x, y, w, h, 14, true); ctx.shadowBlur = 0;
    ctx.save(); rr(x, y, w, h, 14); ctx.clip(); ctx.fillStyle = c.col; ctx.fillRect(x, y, w, 70); ctx.restore();
    ctx.strokeStyle = sel ? c.col : INK; ctx.lineWidth = sel ? 5 : 2; ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.arcTo(x + w, y, x + w, y + h, 14); ctx.arcTo(x + w, y + h, x, y + h, 14); ctx.arcTo(x, y + h, x, y, 14); ctx.arcTo(x, y, x + w, y, 14); ctx.closePath(); ctx.stroke();
    fitText(c.title, x + w / 2, y + 40, w - 30, 32, FD, '#fff', 'center');
    fitText(c.sub, x + w / 2, y + 62, w - 30, 16, FH, 'rgba(255,255,255,.92)', 'center');
    if (c.id === 'normal') { drawKid(x + w / 2 - 22, y + 140, { ...CH[1].look, scale: 1.2, t: S.tick, wave: true }); drawKid(x + w / 2 + 22, y + 140, { ...CH[2].look, scale: 1.2, face: -1, t: S.tick }); }
    else { drawAdult(x + w / 2, y + 142, -1, S.tick, false, { scale: .85, angry: true, brows: true }); }
    c.chips.forEach(([k, label], n) => { const cy = y + 170 + n * 36; chipIcon(k, x + 44, cy, c.col); fitText(label, x + 68, cy + 7, w - 90, 20, FD, INK); });
    ctx.restore();
  });
  fitText('← → to choose · Enter to confirm · or tap a card', 480, 452, 700, 17, FH, '#55607a', 'center');
  btn('diffBack', 20, 484, 120, 40, '← Back', { size: 18 });
}
function drawSticker(a, x, y, r, got) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-.08);
  ctx.beginPath(); for (let i = 0; i <= 48; i++) { const t = i / 48 * Math.PI * 2, rad = r + (i % 2 ? 0 : 3); ctx.lineTo(Math.cos(t) * rad, Math.sin(t) * rad); } ctx.closePath();
  ctx.fillStyle = got ? a.col : '#dfe3ea'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = got ? 'rgba(255,255,255,.75)' : '#c3c9d4'; ctx.beginPath(); ctx.arc(0, 0, r - 6, 0, Math.PI * 2); ctx.stroke();
  fitText(got ? a.icon : '?', 0, 1, r * 1.45, Math.round(r * .62), FD, got ? (a.ink ? INK : '#fff') : '#9aa3b2', 'center', 'middle');
  ctx.restore();
}
function drawStickers() {
  fitText('STICKER BOOK', 480, 50, 600, 36, FD, INK, 'center');
  fitText(stickerCount() + ' of ' + ACH.length + ' stickers · ' + outfitsOpen() + ' of ' + OUTFITS.length + ' outfits unlocked' + (OUTFITS[outfitsOpen()] ? ' · next outfit at ' + OUTFITS[outfitsOpen()].need + ' stickers' : ''), 480, 76, 640, 17, FH, GREY, 'center');
  ACH.forEach((a, i) => {
    const x = 34 + (i % 4) * 226, y = 90 + Math.floor(i / 4) * 96, ok = !!ACHV[a.id];
    ctx.save(); ctx.fillStyle = ok ? '#fffdf4' : 'rgba(255,255,255,.75)'; ctx.strokeStyle = ok ? INK : '#b7c0cf'; ctx.lineWidth = 2; rr(x, y, 214, 86, 10, true); ctx.restore();
    drawSticker(a, x + 38, y + 43, 27, ok);
    fitText(a.name, x + 74, y + 26, 132, 15, FD, ok ? INK : GREY);
    paraFit(a.desc, x + 74, y + 30, 132, 50, 14, FH, ok ? '#55607a' : GREY);
  });
  btn('back', 20, 486, 120, 38, '← Back', { size: 18 });
}
function drawToasts() {
  if (S.fsMsg > 0) { S.fsMsg--; ctx.save(); ctx.font = '17px ' + FD; const w = 420; ctx.fillStyle = 'rgba(31,42,68,.9)'; rr(480 - w / 2, 64, w, 34, 10); fitText('Full screen is not available in this window.', 480, 82, w - 20, 16, FD, '#fff', 'center', 'middle'); ctx.restore(); }
  const t = S.toasts[0]; if (!t) return;
  const a = t.a, k = Math.max(0, Math.min(1, t.life / 20, (220 - t.life) / 12));
  ctx.save(); ctx.globalAlpha = k;
  const x = W - 382, y = H - 100;
  ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5; rr(x, y, 368, 66, 10, true);
  drawSticker(a, x + 36, y + 33, 23, true);
  fitText(t.head || 'Sticker unlocked!', x + 70, y + 27, 284, 14, FD, MARGIN);
  fitText(a.name, x + 70, y + 52, 284, 20, FD, INK);
  ctx.restore();
}
// ---------- character select (fighting-game style) ----------
const STATS = [[5, 3, 'Beat the Bell'], [3, 5, 'Brain Scan'], [3, 4, 'Stage Presence'], [4, 3, 'Kickflip Dodge']];
const POWER = ['Freezes the clock for 5 seconds.', 'Reveals every item for 4 seconds, or crosses out a wrong quiz answer.', 'Lamps, dogs and hall monitors ignore her for 3 seconds.', 'Dashes on his board. Nothing can hit him mid-dash.'];
function bars(label, n, x, y, col) {
  fitText(label, x, y + 10, 70, 13, FD, '#55607a');
  for (let i = 0; i < 5; i++) { ctx.fillStyle = i < n ? col : '#e3e7ef'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(x + 76 + i * 30, y, 26, 12, 3, true); }
}
function drawPanel(side, col) {
  const px = side < 0 ? 18 : 602, pw = 340, py = 92, ph = 400;
  ctx.save(); ctx.beginPath();
  if (side < 0) { ctx.moveTo(px, py); ctx.lineTo(px + pw, py); ctx.lineTo(px + pw - 34, py + ph); ctx.lineTo(px, py + ph); }
  else { ctx.moveTo(px + 34, py); ctx.lineTo(px + pw, py); ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph); }
  ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.save(); ctx.clip();
  ctx.fillStyle = col; ctx.globalAlpha = .16; ctx.fillRect(px, py, pw, ph);
  ctx.globalAlpha = .1; for (let i = -10; i < 20; i++) { ctx.beginPath(); ctx.moveTo(px + i * 34 + (OPT.calm ? 0 : (S.tick * .4) % 34), py); ctx.lineTo(px + i * 34 + 120 + (OPT.calm ? 0 : (S.tick * .4) % 34), py + ph); ctx.lineWidth = 12; ctx.strokeStyle = col; ctx.stroke(); }
  ctx.restore(); ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
  return { px, pw, py, ph, cx: px + pw / 2 };
}
function drawFighter(p, side) {
  const { px, py, pw, cx } = drawPanel(side, P_COL[p]);
  const ch = S.cur[p], c = CH[ch], locked = S.lock[p], st = STATS[ch];
  const e = Math.min(1, S.selT[p] / 14), off = (1 - (1 - Math.pow(1 - e, 3))) * 170 * side; // slides in from the outer edge
  const lt = S.lockT[p], hop = locked && lt < 26 ? Math.sin(lt / 26 * Math.PI) * 40 : 0;
  const bob = OPT.calm ? 0 : Math.sin(S.tick * .09 + p) * 3;
  ctx.save(); ctx.fillStyle = 'rgba(31,42,68,.16)'; ctx.beginPath(); ctx.ellipse(cx + off, py + 272, 52 - hop * .4, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  if (locked && lt < 16 && !OPT.calm) { ctx.save(); ctx.globalAlpha = 1 - lt / 16; ctx.strokeStyle = P_COL[p]; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(cx, py + 204, 40 + lt * 7, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  drawKid(cx + off, py + 270 - hop + (locked ? 0 : bob), { ...lookFor(ch, S.outfit[p]), scale: 2.9, face: side < 0 ? 1 : -1, t: S.tick, moving: !locked && S.selT[p] < 24, air: hop > 4, glide: ch === 2 && hop > 4, board: ch === 3 && hop > 4, wave: locked && lt >= 26 });
  ctx.fillStyle = P_COL[p]; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(side < 0 ? px + 12 : px + pw - 60, py + 12, 48, 26, 6, true);
  fitText('P' + (p + 1), side < 0 ? px + 36 : px + pw - 36, py + 31, 40, 17, FD, INK, 'center');
  fitText(c.name.toUpperCase(), cx, py + 58, pw - 70, 34, FD, INK, 'center');
  fitText(c.club, cx, py + 78, pw - 70, 16, FH, '#55607a', 'center');
  paraFit(BLURB[ch], cx, py + 82, pw - 80, 38, 14, FH, BLUE, 'center');
  // outfit chooser
  const n = outfitsOpen(), oy = py + 282;
  if (!locked && n > 1) { btn('ofL' + p, cx - 118, oy, 30, 24, '◀', { size: 13 }); btn('ofR' + p, cx + 88, oy, 30, 24, '▶', { size: 13 }); }
  fitText(OUTFITS[S.outfit[p]].name, cx, oy + 17, 170, 15, FD, INK, 'center');
  // stats, then the power on its own card
  ctx.strokeStyle = 'rgba(31,42,68,.15)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px + 36, py + 316); ctx.lineTo(px + pw - 44, py + 316); ctx.stroke();
  const bx = side < 0 ? px + 34 : px + 74;
  bars('SPEED', st[0], bx, py + 326, P_COL[p]); bars('JUMP', st[1], bx, py + 344, P_COL[p]);
  const cardX = side < 0 ? px + 24 : px + 54, cardW = pw - 78;
  ctx.save(); ctx.fillStyle = P_COL[p]; ctx.globalAlpha = .22; rr(cardX, py + 362, cardW, 32, 8); ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.fillStyle = 'rgba(0,0,0,0)'; rr(cardX, py + 362, cardW, 32, 8, true); ctx.restore();
  fitText('POWER · ' + st[2].toUpperCase(), cardX + cardW / 2, py + 375, cardW - 16, 12, FD, INK, 'center');
  fitText(POWER[ch], cardX + cardW / 2, py + 390, cardW - 16, 14, FH, '#33405c', 'center');
  if (locked) {
    ctx.save(); ctx.translate(cx + (side < 0 ? 90 : -90), py + 150); ctx.rotate(side < 0 ? .22 : -.22);
    ctx.strokeStyle = GREEN; ctx.lineWidth = 4; ctx.strokeRect(-56, -18, 112, 34); fitText('READY!', 0, 8, 104, 24, FD, GREEN, 'center'); ctx.restore();
  }
}
function drawRival() {
  const { py, cx } = drawPanel(1, MARGIN);
  ctx.save(); ctx.globalAlpha = .28; try { ctx.filter = 'brightness(0)'; } catch (e) { /* not supported */ }
  drawAdult(cx, py + 292, -1, S.tick, false, { scale: 2.5 }); ctx.restore();
  fitText('?', cx, py + 200, 80, 64, FD, '#fff', 'center');
  fitText('FINAL BOSS', cx, py + 72, 280, 34, FD, MARGIN, 'center');
  fitText('Pass all six periods to face him.', cx, py + 340, 280, 17, FH, '#55607a', 'center');
}
function drawSelect() {
  fitText(two() ? 'CHOOSE YOUR FIGHTERS' : 'CHOOSE YOUR STUDENT', 480, 50, 560, 34, FD, INK, 'center');
  fitText(S.plan === 'tut' ? 'Tutorial' : S.plan === 'boss' ? 'Two-Player Boss · ' + (hard() ? 'Difficult' : 'Normal') : S.plan === 'duo' ? 'Two-Player Mode · ' + (hard() ? 'Difficult' : 'Normal') : (S.plan === 'daily' ? 'Daily Challenge · ' + TWISTS.find(t => t.id === S.dailyTwist).name : S.plan === 'level' ? PERIODS[S.levelPick].title : 'Story Mode') + ' · ' + (hard() ? 'Difficult' : 'Normal'), 480, 76, 560, 17, FH, '#55607a', 'center');
  drawFighter(0, -1);
  if (two()) drawFighter(1, 1); else drawRival();
  const pulse = OPT.calm ? 0 : Math.sin(S.tick * .15) * 1.5;
  if (!two()) { ctx.save(); ctx.translate(480, 128); ctx.rotate(-.06); text('VS', 3, 3, 40, FD, 'rgba(31,42,68,.25)', 'center'); text('VS', 0, 0, 40, FD, MARGIN, 'center'); ctx.restore(); }
  for (let i = 0; i < 4; i++) {
    const r = cardRect(i), c = CH[i], who = [0, 1].filter(p => p < S.mode && S.cur[p] === i), hov = S.hover === 'tile' + i;
    UI.push({ id: 'tile' + i, ...r });
    ctx.save(); if (hov) { ctx.shadowColor = 'rgba(242,182,50,.9)'; ctx.shadowBlur = 18; } ctx.fillStyle = hov ? '#fff1b8' : who.length ? '#fff7d6' : '#fff'; rr(r.x, r.y, r.w, r.h, 10); ctx.shadowBlur = 0; ctx.clip();
    ctx.fillStyle = 'rgba(31,42,68,.06)'; ctx.fillRect(r.x, r.y + r.h * .55, r.w, r.h);
    drawKid(r.x + r.w / 2, r.y + 136, { ...c.look, scale: 2.4, face: 1, t: S.tick });
    ctx.fillStyle = INK; ctx.fillRect(r.x, r.y + r.h - 22, r.w, 22);
    fitText(c.name.toUpperCase(), r.x + r.w / 2, r.y + r.h - 6, r.w - 10, 14, FD, '#fff', 'center');
    ctx.restore();
    ctx.save(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(r.x + 10, r.y); ctx.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, 10); ctx.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, 10); ctx.arcTo(r.x, r.y + r.h, r.x, r.y, 10); ctx.arcTo(r.x, r.y, r.x + r.w, r.y, 10); ctx.closePath(); ctx.stroke();
    who.forEach((p, n) => {
      const inset = n * 6; ctx.strokeStyle = P_COL[p]; ctx.lineWidth = 5 + (S.lock[p] ? 0 : pulse);
      ctx.strokeRect(r.x - 4 + inset, r.y - 4 + inset, r.w + 8 - inset * 2, r.h + 8 - inset * 2);
      ctx.fillStyle = P_COL[p]; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(p === 0 ? r.x - 8 : r.x + r.w - 30, r.y - 12, 38, 20, 5, true);
      fitText(S.lock[p] ? '✓ P' + (p + 1) : 'P' + (p + 1), p === 0 ? r.x + 11 : r.x + r.w - 11, r.y + 3, 34, 13, FD, INK, 'center');
    });
    ctx.restore();
  }
  btn('selBack', 420, 476, 120, 38, '← Back', { size: 17 });
}
function drawStory() {
  note(150, 46, 660, 400, -.01); fitText('THE STORY', 480, 106, 560, 40, FD, INK, 'center');
  paraFit(['It is the last day of the semester, and Caryl, Rod, Amber and Louie made a promise: nobody graduates alone.',
    'Six periods stand in the way: vanishing homework, a blacked-out chem lab, a cafeteria food fight, a yearbook hunt under the dean\'s lamps and a flooded hallway at the last bell.',
    'Caryl freezes the clock, Rod\'s Brain Scan spots everything, Amber slips past any lamp or dog, and Louie kickflips through trouble.',
    two() ? 'Two of you today? Share the hearts, split the work and watch each other\'s backs, all the way to the thesis defense against Dean Vilchez!' : 'Survive the day, beat the bell, then defend your thesis against Dean Vilchez himself!'],
    480, 122, 570, 300, 24, FH, INK, 'center', .4);
  btn('storyBack', 20, 484, 120, 40, '← Back', { size: 18 });
  btn('storyNext', 760, 484, 180, 40, 'Start the day ▶', { primary: true, size: 18 });
}
function drawCut() {
  const t = S.cutT, B = PERIODS[NP - 1];
  const x = t < 100 ? 990 - t / 100 * 200 : 790, sc = t < 150 ? 1 : Math.min(3, 1 + (t - 150) / 80 * 2);
  if (t > 110 && t < 150 && t % 10 < 5 && !OPT.calm) { ctx.fillStyle = 'rgba(10,14,28,.45)'; ctx.fillRect(0, 0, W, H); }
  if (t >= 150) { ctx.fillStyle = 'rgba(10,14,28,' + Math.min(.3, (t - 150) / 250) + ')'; ctx.fillRect(0, 0, W, H); }
  ctx.save();
  if (t >= 150 && t < 232 && !OPT.calm) ctx.translate(rand(-3, 3), rand(-2, 2));
  if (t >= 150) { const g = ctx.createRadialGradient(x, FLOOR - 40 * sc, 10, x, FLOOR - 40 * sc, 75 * sc); g.addColorStop(0, 'rgba(224,82,90,.35)'); g.addColorStop(1, 'rgba(224,82,90,0)'); ctx.fillStyle = g; ctx.fillRect(x - 80 * sc, FLOOR - 120 * sc, 160 * sc, 120 * sc); }
  drawAdult(x, FLOOR, -1, S.tick, t < 100, { scale: sc, angry: t >= 150, brows: t >= 150 });
  ctx.restore();
  if (t > 70 && t < 150) B.bubble('Not so fast! Defend your thesis!', x - 10, FLOOR - 98);
  if (t > 240) B.bubble('REVISIONS... FOR EVERYONE!', x - 70, FLOOR - 262);
  if (t > 270) {
    const k = Math.min(1, (t - 270) / 20), y = 200;
    ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = INK; ctx.fillRect(0, y, W, 86);
    ctx.fillStyle = MARGIN; ctx.fillRect(0, y, W, 6); ctx.fillRect(0, y + 80, W, 6);
    fitText('FINAL BOSS', 480 - (1 - k) * 200, y + 34, 400, 18, FD, PENCIL, 'center');
    fitText('DEAN VILCHEZ', 480 + (1 - k) * 200, y + 70, 800, 38, FD, '#fff', 'center');
    ctx.restore();
  }
  btn('skipCut', 806, 488, 140, 38, 'Skip ▶', { size: 17 });
}
// ---------- boss defeat scene ----------
function outroStep() {
  const t = S.cutT, b = PERIODS[NP - 1].b;
  if (t === 50) tone(700, .9, 'triangle', .06, -500);
  if (t >= 50 && t < 130 && t % 8 === 0) burst(b.x + rand(-40, 40), FLOOR - rand(20, 200), '#fff', 4, 2);
  if (t === 230) { sfx.win(); live().forEach((pl, n) => voice(pl.ch, 'cheer', .3 + n * .2)); }
  if (t > 230 && t % 4 === 0) { const cols = [MARGIN, PENCIL, BLUE, GREEN, '#8e4ec6']; FX.push({ kind: 'p', x: rand(0, W), y: -10, vx: rand(-1, 1), vy: rand(1, 2.5), life: 150, color: cols[ri(0, 4)], r: rand(2.5, 4.5) }); }
}
function drawOutro() {
  const t = S.cutT, B = PERIODS[NP - 1], b = B.b, away = b.x < 480 ? -1 : 1;
  const sc = t < 50 ? 3 : Math.max(1, 3 - (t - 50) / 80 * 2);
  const x = t < 200 ? b.x : b.x + (t - 200) * 4 * away; // shrinks, then sulks off the nearest side
  if (x > -60 && x < W + 60) {
    drawAdult(x, FLOOR, t < 200 ? b.face : away, S.tick, t >= 200, { scale: sc });
    if (t < 130) for (let i = 0; i < 3; i++) { const a = S.tick * .12 + i * 2.1; text('★', x + Math.cos(a) * 10 * sc, FLOOR - 80 * sc + Math.sin(a) * 3 * sc, 20, FH, PENCIL, 'center'); }
  }
  if (t > 130 && t < 215) B.bubble('Fine... your thesis is APPROVED.', x, FLOOR - 104);
  for (const pl of live()) {
    const hop = t > 220 ? Math.abs(Math.sin((t + pl.id * 9) * .18)) * 16 : 0;
    drawKid(pl.x + pl.w / 2, pl.y + pl.h - hop, { ...lookOf(pl), face: x > pl.x ? 1 : -1, t: S.tick, air: hop > 3, wave: t > 220 });
  }
  for (const f of FX) { ctx.globalAlpha = Math.min(1, f.life / 20); if (f.kind === 'p') { ctx.fillStyle = f.color; circ(f.x, f.y, f.r); } else fitText(f.s, f.x, f.y, 200, 18, FD, f.color, 'center'); }
  ctx.globalAlpha = 1;
  if (t > 240) {
    const k = Math.min(1, (t - 240) / 20), y = 190;
    ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = INK; ctx.fillRect(0, y, W, 86);
    ctx.fillStyle = GREEN; ctx.fillRect(0, y, W, 6); ctx.fillRect(0, y + 80, W, 6);
    fitText('DEAN VILCHEZ IS DEFEATED', 480 - (1 - k) * 200, y + 32, 600, 17, FD, PENCIL, 'center');
    fitText('SCHOOL\'S OUT!', 480 + (1 - k) * 200, y + 70, 800, 40, FD, '#fff', 'center');
    ctx.restore();
  }
  btn('skipOutro', 806, 488, 140, 38, 'Skip ▶', { size: 17 });
}

// ---------- tutorial room ----------
const keysFor = a => keyLabel(BIND.p1[a]) + ' / ' + keyLabel(BIND.p2[a]);
let tutDone = false;
try { tutDone = localStorage.getItem('lbs-tut') === '1'; } catch (e) { /* storage blocked */ }
function drawStar(x, y, r) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(S.tick * .05) * .2); ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r; ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
  ctx.closePath(); ctx.fillStyle = PENCIL; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
}
const TUT = {
  start(next) {
    this.next = next; this.si = 0; this.shots = []; this.target = null;
    setLayout(DEFAULT_PLAT); FX = []; S.banner = null; resetPlats(); DOGS = []; S.total = 0; S.time = 0; S.mt = 0;
    this.list = ['run', 'jump', 'climb', 'drop', 'wrap', ['sprint', 'double', 'glide', 'dash'][PL[0].ch], ...(PL[0].ch !== 3 ? ['power'] : []), 'star', 'throw', 'end'];
    PL.forEach((pl, n) => { pl.out = false; placePlayer(pl, 120 + n * 40); });
    setState('tut'); this.begin();
  },
  step() { return this.list[this.si]; },
  text() {
    switch (this.step()) {
      case 'run': return 'Run left and right with ' + keysFor('left') + ' and ' + keysFor('right') + '.';
      case 'jump': return 'Jump onto a glowing desk with ' + keysFor('jump') + '. Hold the key to jump higher.';
      case 'climb': return 'Keep climbing: reach one of the glowing shelves near the top.';
      case 'drop': return 'Drop down through the platforms with ' + keysFor('down') + ' until you reach the floor.';
      case 'wrap': return 'Run off the left or right edge of the screen. You come back on the other side!';
      case 'sprint': return 'Caryl\'s special move: she runs 30% faster. Sprint across the room!';
      case 'double': return 'Rod\'s special move: jump, then press jump again in mid-air.';
      case 'glide': return 'Amber\'s special move: jump, then keep holding ' + keysFor('jump') + ' while you fall to glide.';
      case 'dash': return 'Louie\'s special move: press ' + keysFor('dash') + ' to dash on his skateboard.';
      case 'power': return nameOf(PL[0]) + '\'s power, ' + PW_NAME[PL[0].ch] + ': press ' + keysFor('dash') + '. ' + POWER[PL[0].ch];
      case 'star': return 'Grab the gold star.';
      case 'throw': return 'Grab the book, face the cardboard dean and press ' + keysFor('act') + ' to throw it.';
      default: return 'Great job! Press P or Esc any time to pause. You are ready for class!';
    }
  },
  begin() {
    const pl = PL[0]; this.t = 0; this.cnt = 0; this.sx = pl.x; this.wraps = pl.wraps || 0; this.air = pl.airJ || 0; this.dropped = false; this.obj = null;
    if (this.step() === 'star') { const s = pickSpots(1, q => q.lvl <= 240)[0]; this.obj = { k: 'star', x: s.x, y: s.y }; }
    if (this.step() === 'throw') { this.obj = { k: 'book', x: 350, y: FLOOR - 26 }; this.target = { x: 840, y: FLOOR - 90, w: 50, h: 90, hit: 0 }; }
    if (this.step() === 'end') sfx.win();
    announce(this.text());
  },
  advance() { burst(PL[0].x + 11, PL[0].y, PENCIL, 16, 3); sfx.get(); this.si++; this.begin(); },
  finish() { tutDone = true; try { localStorage.setItem('lbs-tut', '1'); } catch (e) { /* storage blocked */ } if (this.next === 'story') startOpening(); else { setState('levels'); S.msel = 0; } },
  update() {
    const pl = PL[0]; this.t++;
    for (const p of live()) updatePlayer(p);
    if (pl.drop > 0) this.dropped = true;
    const on = pl.onGround ? pl.on : null;
    switch (this.step()) {
      case 'run': if (Math.abs(pl.x - this.sx) > 140) this.advance(); break;
      case 'jump': if (on && on.k !== 'floor') this.advance(); break;
      case 'climb': if (on && on.k !== 'floor' && on.y <= 240) this.advance(); break;
      case 'drop': if (this.dropped && on && on.k === 'floor') this.advance(); break;
      case 'wrap': if ((pl.wraps || 0) > this.wraps) this.advance(); break;
      case 'sprint': if (Math.abs(pl.vx) > 4.8) this.cnt++; if (this.cnt > 50) this.advance(); break;
      case 'double': if ((pl.airJ || 0) > this.air) this.advance(); break;
      case 'glide': if (pl.gliding) this.cnt++; if (this.cnt > 40) this.advance(); break;
      case 'power': if ((pl.pwCD || 0) > 0) this.advance(); break;
      case 'dash': if (pl.dashT > 0) this.advance(); break;
      case 'star': if (this.obj && overlap(pl, boxAt(this.obj.x, this.obj.y, 14))) { this.obj = null; this.advance(); } break;
      case 'throw': {
        const tg = this.target;
        if (this.obj && overlap(pl, boxAt(this.obj.x, this.obj.y, 14))) { pl.ammo = ['book']; this.obj = null; sfx.get(); }
        if (CTRL[0].aq && pl.ammo.length) {
          pl.ammo.shift(); const tx = tg.x + 25, ty = tg.y + 30, sx = pl.x + pl.w / 2, sy = pl.y + 14; let vx, vy, g;
          if ((tx - sx) * pl.face > 0) { const d = Math.hypot(tx - sx, ty - sy) || 1; vx = (tx - sx) / d * 11; vy = (ty - sy) / d * 11; g = 0; } else { vx = pl.face * 10; vy = -2.5; g = .2; }
          this.shots.push({ x: sx, y: sy, vx, vy, g, r: 0 }); sfx.throw();
        }
        for (const s of this.shots) {
          s.vy += s.g; s.x += s.vx; s.y += s.vy; s.r += .3;
          if (!tg.hit && overlap(boxAt(s.x, s.y, 9), tg)) { s.dead = true; tg.hit = 1; sfx.hit(); burst(s.x, s.y, '#fff', 12, 3); }
          else if (s.x < -30 || s.x > W + 30 || s.y > FLOOR) s.dead = true;
        }
        this.shots = this.shots.filter(s => !s.dead);
        if (!this.obj && !pl.ammo.length && !this.shots.length && !tg.hit) this.obj = { k: 'book', x: 350, y: FLOOR - 26 }; // missed: try again
        if (tg.hit && ++tg.hit > 40) { this.target = null; this.advance(); }
        break;
      }
      default: if (this.t > 170) this.finish();
    }
  },
  draw() {
    const st = this.step(), pl = PL[0], pulse = OPT.calm ? 1 : .6 + .4 * Math.sin(S.tick * .15);
    const hl = st === 'jump' ? PLAT.filter(p => p.k === 'desk') : st === 'climb' ? PLAT.filter(p => p.k !== 'floor' && p.y <= 240) : [];
    if (hl.length) { ctx.save(); ctx.strokeStyle = PENCIL; ctx.lineWidth = 4; ctx.globalAlpha = pulse; for (const p of hl) ctx.strokeRect(p.x - 3, p.y - 3, p.w + 6, PT + 6); ctx.restore(); }
    if (st === 'wrap') { ctx.save(); ctx.globalAlpha = pulse; text('◀', 26, 300, 40, FD, MARGIN, 'center'); text('▶', W - 26, 300, 40, FD, MARGIN, 'center'); ctx.restore(); }
    if (st === 'drop' && pl.onGround && pl.on && pl.on.k !== 'floor') text('▼', pl.x + pl.w / 2, pl.y + pl.h + 34, 24, FD, MARGIN, 'center');
    if (this.target) {
      const tg = this.target;
      ctx.save(); if (tg.hit) { ctx.translate(tg.x + 25, FLOOR); ctx.rotate(Math.min(.5, tg.hit * .02)); ctx.translate(-(tg.x + 25), -FLOOR); }
      ctx.fillStyle = '#c88a4e'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(tg.x + 18, FLOOR - 16, 14, 16, 2, true);
      drawAdult(tg.x + 25, FLOOR - 4, -1, 0, false, { scale: 1.15 });
      ctx.fillStyle = '#fff'; circ(tg.x + 25, FLOOR - 48, 9, true); ctx.fillStyle = MARGIN; circ(tg.x + 25, FLOOR - 48, 4);
      ctx.restore();
      if (pl.ammo.length) text('▼', tg.x + 25, tg.y - 22 + Math.sin(S.tick * .12) * 4, 22, FD, MARGIN, 'center');
    }
    if (this.obj) {
      if (this.obj.k === 'star') drawStar(this.obj.x, this.obj.y, 13); else drawAmmo('book', this.obj.x, this.obj.y);
      text('▼', this.obj.x, this.obj.y - 22 + Math.sin(S.tick * .12) * 4, 20, FD, MARGIN, 'center');
    }
    for (const s of this.shots) drawAmmo('book', s.x, s.y, .9, s.r);
  },
  hud() {
    const n = this.list.length;
    ctx.save(); ctx.fillStyle = 'rgba(247,249,252,.96)'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(76, 10, 716, 84, 10, true);
    fitText('TUTORIAL · STEP ' + Math.min(this.si + 1, n) + ' OF ' + n, 92, 30, 420, 12, FD, GREY);
    for (let i = 0; i < n; i++) { ctx.fillStyle = i < this.si ? GREEN : i === this.si ? PENCIL : '#d5dbe6'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; circ(570 + i * 24, 25, 7, true); }
    paraFit(this.text(), 434, 34, 680, 56, 22, FH, INK, 'center');
    ctx.restore();
    btn('tutSkip', 804, 14, 142, 40, 'Skip tutorial', { size: 15 });
  }
};

// ---------- level select ----------
let LVBEST = {};
try { LVBEST = JSON.parse(localStorage.getItem('lbs-grades') || '{}') || {}; } catch (e) { LVBEST = {}; }
function pickLevel(n) {
  if (!lvOpen(n)) { sfx.bad(); S.lockMsg = { n, t: 150 }; return; }
  S.fromLevels = true;
  if (n === 0) { S.plan = 'tut'; S.mode = 1; goSelect(); return; }
  if (n === 7) { const dd = daily(); Object.assign(S, { plan: 'daily', mode: 1, levelPick: dd.period, dailySeed: dd.seed, dailyTwist: dd.twist.id, diff: 'normal' }); goSelect(); return; }
  if (n === 8) { S.plan = 'boss'; S.mode = 2; setState('diff'); S.msel = hard() ? 1 : 0; return; }
  S.plan = 'level'; S.mode = 1; S.levelPick = n - 1;
  setState('diff'); S.msel = hard() ? 1 : 0;
}
function lvRect(i) { return i < 5 ? { x: 26 + i * 184, y: 96, w: 172, h: 176 } : { x: 118 + (i - 5) * 184, y: 286, w: 172, h: 176 }; }
function scaled(x, y, s, fn) { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); fn(); ctx.restore(); }
function lvIcon(i, cx, cy) {
  switch (i) {
    case 0: drawKid(cx, cy + 24, { ...CH[0].look, scale: 1.1, t: S.tick, wave: true }); drawStar(cx + 34, cy - 14, 11); break;
    case 1: scaled(cx, cy, 1.7, () => drawPage(0, 0, -.15)); break;
    case 2: scaled(cx, cy, 1.6, () => drawFlask(0, 0, 'blue')); break;
    case 3: scaled(cx - 16, cy, 1.4, () => drawMilk(0, 0)); scaled(cx + 18, cy, 1.4, () => drawCupcake(0, 0)); break;
    case 4: drawKid(cx, cy + 24, { ...NPC_LOOKS[0], scale: 1.2, sit: true, t: S.tick }); ctx.fillStyle = BLUE; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(cx + 10, cy, 14, 11, 2, true); break;
    case 5: ctx.save(); ctx.translate(cx - 12, cy); ctx.rotate(-.1); ctx.fillStyle = '#ffe66d'; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.fillRect(-14, -14, 28, 28); ctx.strokeRect(-14, -14, 28, 28); text('7', 0, 8, 20, FD, INK, 'center'); ctx.restore();
      ctx.fillStyle = '#7ac35b'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(cx + 12, cy - 22, 26, 44, 3, true); break;
    case 6: drawAdult(cx, cy + 28, -1, 0, false, { scale: .72, angry: true, brows: true }); break;
    case 7: { ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(cx - 26, cy - 26, 52, 50, 6, true); ctx.fillStyle = '#8e4ec6'; rr(cx - 26, cy - 26, 52, 14, 6, true); ctx.fillStyle = INK; circ(cx - 14, cy - 28, 3); circ(cx + 14, cy - 28, 3); text(String(new Date().getDate()), cx, cy + 16, 24, FD, INK, 'center'); ctx.restore(); break; }
    default: drawKid(cx - 34, cy + 24, { ...CH[1].look, t: S.tick, wave: true }); drawKid(cx + 34, cy + 24, { ...CH[2].look, face: -1, t: S.tick }); drawAdult(cx, cy + 28, -1, 0, false, { scale: .6, angry: true, brows: true });
  }
}
function drawLevels() {
  fitText('LEVEL SELECT', 480, 50, 600, 34, FD, INK, 'center');
  fitText('Stars collected: ' + totalStars() + ' / 18', 480, 78, 700, 18, FD, '#b07d00', 'center');
  const items = menuItems(), dd = daily();
  for (let i = 0; i < 9; i++) {
    const r = lvRect(i), id = 'lv' + i, sel = items[S.msel] === id || S.hover === id, tut = i === 0, day = i === 7, duo = i === 8, per = !tut && !day && !duo;
    UI.push({ id, ...r });
    ctx.save(); if (sel) { ctx.shadowColor = 'rgba(242,182,50,.8)'; ctx.shadowBlur = 16; }
    ctx.fillStyle = sel ? '#fff7d6' : '#fff'; ctx.strokeStyle = sel ? (duo ? MARGIN : PENCIL) : INK; ctx.lineWidth = sel ? 5 : 2; rr(r.x, r.y, r.w, r.h, 12, true); ctx.shadowBlur = 0;
    ctx.fillStyle = duo ? MARGIN : tut ? GREEN : day ? '#8e4ec6' : BLUE; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; rr(r.x + 10, r.y + 10, 42, 22, 6, true);
    fitText(tut ? 'HOW' : day ? 'DAY' : duo ? '2P' : 'P' + i, r.x + 31, r.y + 26, 36, 13, FD, '#fff', 'center');
    ctx.restore();
    lvIcon(i, r.x + r.w / 2, r.y + 62);
    const title = tut ? 'Tutorial' : day ? 'Daily Challenge' : duo ? 'Two-Player Boss' : PERIODS[i - 1].title;
    const sub = tut ? 'Learn every move' : day ? 'P' + (dd.period + 1) + ' · ' + dd.twist.name : duo ? '2 players · ' + PERIODS[NP - 1].title : 'Period ' + i + ' · ' + PERIODS[i - 1].subject;
    fitText(title, r.x + r.w / 2, r.y + 108, r.w - 16, 18, FD, INK, 'center');
    fitText(sub, r.x + r.w / 2, r.y + 126, r.w - 16, 14, FH, GREY, 'center');
    if (per) { drawStarRow(r.x + r.w / 2, r.y + 146, starsFor(LVBEST[i - 1]), 9); fitText(LVBEST[i - 1] ? 'Best grade: ' + LVBEST[i - 1] : 'Not played yet', r.x + r.w / 2, r.y + 168, r.w - 16, 13, FD, LVBEST[i - 1] ? GREEN : GREY, 'center'); }
    else {
      const best = tut ? (tutDone ? 'Completed ✓' : 'Start here!') : day ? (DAILY[dd.key] ? 'Today\'s best: ' + DAILY[dd.key] : 'New challenge today!') : (bestOf('b') ? 'Best score: ' + bestOf('b') : 'Not played yet');
      fitText(best, r.x + r.w / 2, r.y + 156, r.w - 16, 14, FD, (tut && !tutDone) || day ? GREEN : GREY, 'center');
    }
    if (!lvOpen(i)) {
      ctx.save(); ctx.fillStyle = 'rgba(232,236,243,.92)'; rr(r.x + 3, r.y + 3, r.w - 6, r.h - 6, 10); drawLock(r.x + r.w / 2, r.y + 62);
      fitText('LOCKED', r.x + r.w / 2, r.y + 112, r.w - 20, 18, FD, GREY, 'center'); fitText('Reach Period ' + i + ' in Story Mode', r.x + r.w / 2, r.y + 134, r.w - 16, 14, FH, GREY, 'center'); ctx.restore();
    }
  }
  if (S.lockMsg && S.lockMsg.t-- > 0) fitText('Period ' + S.lockMsg.n + ' is locked. Reach it in Story Mode first!', 480, 486, 560, 17, FD, MARGIN, 'center');
  btn('back', 20, 484, 120, 40, '← Back', { size: 18 });
}

// ---------- title icons (top right) ----------
const ICONS = { opts: 1, howto: 1, stickers: 1, full: 1 };
function iconBtn(id, x, y, kind, label) {
  UI.push({ id, x, y, w: 44, h: 44 });
  const items = menuItems(), sel = items && items[S.msel] === id, hov = S.hover === id;
  ctx.save(); ctx.fillStyle = '#fff'; ctx.strokeStyle = sel ? MARGIN : INK; ctx.lineWidth = sel ? 4 : 2; circ(x + 22, y + 22, 21, true);
  ctx.translate(x + 22, y + 22); ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = 2;
  if (kind === 'gear') { for (let i = 0; i < 8; i++) { ctx.save(); ctx.rotate(i * Math.PI / 4); ctx.fillRect(-3, -14, 6, 7); ctx.restore(); } circ(0, 0, 9.5); ctx.fillStyle = '#fff'; circ(0, 0, 4); }
  else if (kind === 'help') text('?', 0, 2, 26, FD, INK, 'center', 'middle');
  else if (kind === 'full') { ctx.lineWidth = 3; ctx.lineCap = 'round'; const a = isFull() ? 4 : 10, b = isFull() ? 10 : 4; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.moveTo(sx * a, sy * b); ctx.lineTo(sx * a, sy * a); ctx.lineTo(sx * b, sy * a); ctx.stroke(); } }
  else { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? 6 : 13; ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad + 1); } ctx.closePath(); ctx.fillStyle = PENCIL; ctx.fill(); ctx.stroke(); }
  ctx.restore();
  if (sel || hov) { ctx.save(); ctx.font = '13px ' + FD; const w = ctx.measureText(label).width + 16, cx = Math.min(x + 22, W - 8 - w / 2); ctx.fillStyle = INK; rr(cx - w / 2, y + 50, w, 22, 6); fitText(label, cx, y + 61, w - 8, 13, FD, '#fff', 'center', 'middle'); ctx.restore(); }
}

// ---------- short scene before each period ----------
const LVCUT = [
  { who: { suit: '#8a5a2e', tie: PENCIL, hair: '#2d1a0e', prop: 'book' }, name: 'Mr. Dela Cruz', say: 'Pop quiz today! Hand in your homework... wait, where did it all go?', react: 'The pages keep vanishing!' },
  { who: { suit: '#26a69a', tie: '#fff', hair: '#1b1b1b', longHair: true, noStache: true, skin: '#8d5a3b', prop: 'book' }, name: 'Ms. Okafor', say: 'Today we mix colours like real paint. Follow the recipe and...', react: 'Who turned off the lights?!', fx: 'dark' },
  { who: { suit: '#e88aa0', tie: '#fff', hair: '#b5452b', longHair: true, noStache: true, prop: 'none' }, name: 'Cafeteria Crew', say: 'Lunch is served! Milk, chicken and cupcakes for everyone!', react: 'Was that a flying tomato?', fx: 'tomato' },
  { who: {}, name: 'Dean Vilchez', say: 'Hall Conduct check! No running, no talking, and no getting caught by my lamps.', react: 'Stay in the shadows. Got it.' },
  { who: { suit: '#5c6f94', tie: '#5c6f94', prop: 'none' }, name: 'Janitor Sal', say: 'Oops... I tipped the mop bucket. The whole floor is flooding!', react: 'Find the locker code and get out!', fx: 'water' }
];
function drawBand(top, main, col) {
  const y = 190; ctx.save(); ctx.fillStyle = INK; ctx.fillRect(0, y, W, 86);
  ctx.fillStyle = col; ctx.fillRect(0, y, W, 6); ctx.fillRect(0, y + 80, W, 6);
  fitText(top, 480, y + 32, 700, 17, FD, PENCIL, 'center'); fitText(main, 480, y + 70, 860, 40, FD, '#fff', 'center'); ctx.restore();
}
function drawLvcut() {
  const t = S.cutT, L = LVCUT[S.pi], B = PERIODS[NP - 1], p = PERIODS[S.pi], pl = PL[0];
  if (L.fx === 'dark' && t > 150) { ctx.fillStyle = 'rgba(3,5,14,' + Math.min(.85, (t - 150) / 40) + ')'; ctx.fillRect(0, 0, W, H); }
  if (L.fx === 'water' && t > 150) { const wy = FLOOR + 34 - Math.min(44, (t - 150) * .5); ctx.fillStyle = 'rgba(58,123,213,.55)'; ctx.fillRect(0, wy, W, H - wy); }
  const k = clamp(t / 70, 0, 1), x = W + 40 - (W + 40 - 730) * (1 - Math.pow(1 - k, 2));
  drawAdult(x, FLOOR, -1, S.tick, k < 1, { ...L.who, scale: 1.15 });
  if (L.fx === 'tomato' && t > 160 && t < 232) { const u = (t - 160) / 72; ctx.fillStyle = '#e4473f'; ctx.strokeStyle = INK; ctx.lineWidth = 2; circ(-20 + u * (W + 40), 300 - Math.sin(u * Math.PI) * 130, 10, true); }
  if (t > 70 && t < 188) B.bubble(L.name + ': ' + L.say, Math.min(x, 690), FLOOR - 112);
  if (t > 180 && t < 268) B.bubble(nameOf(pl) + ': ' + L.react, pl.x + 170, pl.y - 26);
  if (t > 240) { ctx.save(); ctx.globalAlpha = Math.min(1, (t - 240) / 18); drawBand('PERIOD ' + (S.pi + 1) + ' · ' + p.subject.toUpperCase(), p.title.toUpperCase(), BLUE); ctx.restore(); }
  btn('skipLvcut', 806, 488, 140, 38, 'Skip ▶', { size: 17 });
}

// ---------- closing scene after the report card ----------
function startClosing() { FX = []; S.cutT = 0; setState('closing'); sfx.bell(); announce('The semester is over. Caryl, Rod, Amber and Louie graduate together.'); }
function closingStep() {
  const t = S.cutT;
  if (t === 262) { sfx.win(); [0, 1, 2, 3].forEach((c, n) => voice(c, 'cheer', n * .15)); }
  if (t > 262 && t < 540 && t % 3 === 0) { const cols = [MARGIN, PENCIL, BLUE, GREEN, '#8e4ec6']; FX.push({ kind: 'p', x: rand(0, W), y: -10, vx: rand(-1, 1), vy: rand(1, 2.5), life: 160, color: cols[ri(0, 4)], r: rand(2.5, 4.5) }); }
}
function drawCapAt(x, y, rot) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(0, -7); ctx.lineTo(16, 0); ctx.lineTo(0, 7); ctx.closePath(); ctx.fill(); rr(-7, 1, 14, 6, 2); ctx.strokeStyle = PENCIL; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12, 8); ctx.stroke(); ctx.restore(); }
function drawClosing() {
  const t = S.cutT, B = PERIODS[NP - 1], order = [...new Set([...PL.map(p => p.ch), 0, 1, 2, 3])];
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,128,80,.55)'); g.addColorStop(.6, 'rgba(255,196,120,.35)'); g.addColorStop(1, 'rgba(110,70,150,.28)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,226,130,.85)'; circ(770, 140 + t * .12, 46);
  order.forEach((ch, i) => {
    const k = clamp((t - i * 18) / 110, 0, 1), x = -40 + (330 + i * 90 + 40) * (1 - Math.pow(1 - k, 2)), fly = t > 262;
    const hop = t > 250 && !OPT.calm ? Math.abs(Math.sin((t + i * 7) * .18)) * 14 : 0;
    drawKid(x, FLOOR - hop, { ...(PL[i] && PL[i].ch === ch ? lookOf(PL[i]) : CH[ch].look), cap: !fly, t: S.tick + i * 9, moving: k > 0 && k < 1, wave: t > 250, air: hop > 3 });
    if (fly) { const d = t - 262; if (d < 120) drawCapAt(x + Math.sin(d * .1 + i) * 14, FLOOR - 58 - 9 * d + .125 * d * d, d * .15 + i); }
  });
  if (t > 140 && t < 240) B.bubble(nameOf(PL[0]) + ': We did it... together!', 330, FLOOR - 84);
  for (const f of FX) { ctx.globalAlpha = Math.min(1, f.life / 20); if (f.kind === 'p') { ctx.fillStyle = f.color; circ(f.x, f.y, f.r); } }
  ctx.globalAlpha = 1;
  if (t > 300) { ctx.save(); ctx.globalAlpha = Math.min(1, (t - 300) / 20); drawBand('CARYL, ROD, AMBER AND LOUIE GRADUATE TOGETHER', 'SEMESTER COMPLETE!', GREEN); ctx.restore(); }
  if (t > 400) fitText('Thanks for playing Last Bell Scramble!', 480, 320, 600, 22, FD, INK, 'center');
  btn('skipClosing', 806, 488, 140, 38, 'Skip ▶', { size: 17 });
}

// ---------- outfits (unlock with stickers) ----------
const OUTFITS = [ // keep sorted by stickers needed
  { name: 'School Uniform', need: 0 },
  { name: 'Pajama Day', need: 2, shirt: '#a8d8f0', pants: '#f6a5c0', pack: '#ffffff' },
  { name: 'Gym Day', need: 3, shirt: '#f4f6fa', pants: '#3a7bd5', pack: '#e4473f' },
  { name: 'Lab Coat', need: 5, shirt: '#ffffff', pants: '#55607a', pack: '#26a69a', goggles: true },
  { name: 'Graduation', need: 8, shirt: '#1f2a44', pants: '#1f2a44', pack: '#f2b632', cap: true },
  { name: 'Superhero', need: 10, shirt: '#3a7bd5', pants: '#e4473f', pack: '#f2b632', cape: '#e4473f' },
  { name: 'Honor Roll Gold', need: 12, shirt: '#f2c230', pants: '#b8860b', pack: '#fff7d6', shine: true },
  { name: 'Head Chef', need: 14, shirt: '#ffffff', pants: '#55607a', pack: '#e88aa0', chef: true },
  { name: 'Rock Star', need: 16, shirt: '#1f2a44', pants: '#8e4ec6', pack: '#e4473f', shades: true }
];
const outfitsOpen = () => OUTFITS.filter(o => stickerCount() >= o.need).length;
let OUTFIT_SAVE = {};
try { OUTFIT_SAVE = JSON.parse(localStorage.getItem('lbs-outfits') || '{}') || {}; } catch (e) { OUTFIT_SAVE = {}; }
function lookFor(ch, o) {
  const f = OUTFITS[o] || OUTFITS[0], L = { ...CH[ch].look };
  for (const k of ['shirt', 'pants', 'pack']) if (f[k]) L[k] = f[k];
  if (f.cap) L.cap = true; if (f.goggles) L.goggles = true; if (f.shine) L.shine = true; if (f.chef) L.chef = true; if (f.shades) L.shades = true; if (f.cape) L.cape = f.cape;
  return L;
}
const lookOf = pl => lookFor(pl.ch, pl.outfit || 0);
function cycleOutfit(i, d) {
  const n = outfitsOpen(); if (n < 2) return;
  S.outfit[i] = (S.outfit[i] + d + n) % n; OUTFIT_SAVE[S.cur[i]] = S.outfit[i];
  try { localStorage.setItem('lbs-outfits', JSON.stringify(OUTFIT_SAVE)); } catch (e) { /* storage blocked */ }
  sfx.click();
}

// ---------- level locks: reach a period in Story Mode to unlock it ----------
let REACHED = 0;
try { REACHED = Math.max(0, +localStorage.getItem('lbs-reached') || 0); } catch (e) { REACHED = 0; }
function reach(i) { if (i > REACHED) { REACHED = i; try { localStorage.setItem('lbs-reached', String(i)); } catch (e) { /* storage blocked */ } } }
const lvOpen = n => n === 0 || n >= 7 || n - 1 <= REACHED; // card 0 tutorial, 1-6 periods, 7 daily, 8 two-player
function drawLock(x, y) { ctx.save(); ctx.strokeStyle = '#7d8aa3'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y - 6, 11, Math.PI, 0); ctx.stroke(); ctx.fillStyle = '#9aa3b2'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(x - 17, y - 6, 34, 26, 5, true); ctx.fillStyle = INK; circ(x, y + 5, 3.5); ctx.restore(); }
function overlayIntro() {
  const p = PERIODS[S.pi]; note(190, 46, 580, 448, -.01);
  fitText(p.room + (S.plan === 'daily' ? ' · Daily: ' + TWISTS.find(t => t.id === S.dailyTwist).name : hard() ? ' · Difficult' : ''), 480, 96, 500, 19, FH, GREY, 'center'); fitText(p.title, 480, 142, 500, 40, FD, INK, 'center');
  const y = paraFit(p.brief(), 480, 154, 500, 216, 24, FH, INK, 'center', .3);
  const secs = Math.round(S.total / 60);
  fitText('Time: ' + (secs >= 120 ? Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') : secs + ' s'), 480, Math.min(y + 10, 404), 460, 22, FD, MARGIN, 'center');
  btn('quit', 226, 424, 140, 46, 'Quit', { size: 18 });
  btn('howto', 380, 424, 170, 46, 'How to Play', { size: 18 });
  btn('go', 564, 424, 170, 46, 'Start ▶', { primary: true, size: 20 });
}
function overlayClear() {
  const p = PERIODS[S.pi], g = S.grades[S.pi]; note(270, 104, 420, 320, .01);
  fitText(S.pi === NP - 1 ? 'You beat the dean!' : 'Period cleared!', 480, 150, 360, 34, FD, INK, 'center');
  fitText(p.subject + ' grade', 480, 184, 360, 19, FH, GREY, 'center');
  ctx.save(); ctx.translate(480, 242); ctx.rotate(-.12); ctx.strokeStyle = MARGIN; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -14, 38, 0, Math.PI * 2); ctx.stroke(); text(g, 0, 5, 52, FD, MARGIN, 'center'); ctx.restore();
  drawStarRow(480, 296, starsFor(g), 15, S.stT);
  const nb = S.plan === 'daily' && S.dailyNew;
  fitText(nb ? 'New daily best!  ·  Score ' + S.score : 'Time bonus +' + S.bonus + '   ·   Score ' + S.score, 480, 340, 370, 19, nb ? FD : FH, nb ? GREEN : INK, 'center');
  btn('quit', 300, 362, 120, 42, 'Quit', { size: 17 });
  btn('go', 436, 362, 224, 42, isSingle() ? 'Level select ▶' : S.plan === 'boss' ? 'See results ▶' : S.pi < NP - 1 ? 'Next period ▶' : 'Report card ▶', { primary: true, size: 18 });
}
function overlayFail() {
  note(250, 130, 460, 270, -.01);
  const out = S.hearts <= 0;
  fitText(out ? 'Out of hearts!' : 'Try again!', 480, 180, 400, 32, FD, MARGIN, 'center');
  const y = paraFit(S.reason, 480, 190, 380, 54, 20, FH, INK, 'center');
  for (let i = 0; i < S.maxH; i++) drawHeart(480 + (i - (S.maxH - 1) / 2) * 24, Math.min(y + 8, 266), 1.4, i < S.hearts);
  paraFit(out ? 'Spend ' + retryCost() + ' points to refill your hearts and retry, or ' + (isSingle() ? 'go back to Level Select.' : S.plan === 'boss' ? 'see your results.' : 'take your report card home.') : 'Retrying costs a letter grade.', 480, 280, 410, 46, 16, FH, '#55607a', 'center');
  if (out) {
    btn('quit', 262, 340, 92, 42, 'Quit', { size: 16 });
    btn('report', 362, 340, 142, 42, isSingle() ? 'Level select' : S.plan === 'boss' ? 'Results' : 'Report card', { size: 16 });
    btn('go', 512, 340, 186, 42, 'Retry · −' + retryCost() + ' pts', { primary: true, size: 16 });
  } else {
    btn('quit', 280, 342, 120, 42, 'Quit', { size: 17 });
    btn('go', 416, 342, 264, 42, 'Retry period ▶', { primary: true, size: 18 });
  }
}
function overlayBossReport() {
  ctx.fillStyle = 'rgba(31,42,68,.35)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 3; rr(200, 24, 560, 494, 10, true); ctx.fillStyle = MARGIN; ctx.fillRect(200, 24, 560, 6);
  const g = S.grades[NP - 1] || 'INC', won = !!S.grades[NP - 1];
  fitText('TWO-PLAYER RESULTS', 480, 68, 500, 30, FD, INK, 'center');
  fitText('Team: ' + PL.map(nameOf).join(' & ') + ' · ' + (hard() ? 'Difficult' : 'Normal'), 480, 96, 500, 19, FH, '#55607a', 'center');
  fitText(won ? 'Dean Vilchez is defeated!' : 'Dean Vilchez is still standing.', 480, 134, 500, 24, FD, won ? GREEN : MARGIN, 'center');
  ctx.save(); ctx.translate(480, 204); ctx.rotate(-.1); ctx.strokeStyle = MARGIN; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, -14, 40, 0, Math.PI * 2); ctx.stroke(); fitText(g, 0, 6, 70, g === 'INC' ? 28 : 52, FD, MARGIN, 'center'); ctx.restore();
  const [a, b] = PL, mvp = a.pts === b.pts ? null : (a.pts > b.pts ? a : b);
  [['Hearts left', S.hearts + ' / ' + S.maxH], ['Retries bought', String(S.revives)], [nameOf(a) + ' (P1)', a.pts + ' pts'], [nameOf(b) + ' (P2)', b.pts + ' pts'], ['MVP', mvp ? nameOf(mvp) : 'Perfect tie!']]
    .forEach(([k, v], i) => { const y = 280 + i * 28; fitText(k, 270, y, 220, 19, FH, '#55607a'); fitText(v, 690, y, 200, 19, FD, INK, 'right'); });
  fitText('Score  ' + S.score, 480, 436, 300, 26, FD, INK, 'center');
  fitText(S.newBest ? 'New best boss score!' : 'Best  ' + bestOf('b'), 480, 460, 400, 17, FH, S.newBest ? MARGIN : GREY, 'center');
  ctx.restore();
  btn('continue', 360, 470, 240, 40, 'Level select ▶', { primary: true, size: 18 });
}
function overlayReport() {
  if (S.plan === 'boss') { overlayBossReport(); return; }
  ctx.fillStyle = 'rgba(31,42,68,.35)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 3; rr(140, 14, 680, 512, 8, true);
  ctx.fillStyle = BLUE; ctx.fillRect(140, 14, 680, 6);
  fitText('REPORT CARD', 480, 58, 600, 32, FD, INK, 'center');
  const who = (two() ? 'Students: ' + PL.map(nameOf).join(' & ') : 'Student: ' + nameOf(PL[0]) + ' (' + CH[PL[0].ch].club + ')') + ' · ' + (hard() ? 'Difficult' : 'Normal');
  fitText(who, 480, 84, 600, 19, FH, '#55607a', 'center');
  const cols = [166, 310, 480, 772];
  text('SUBJECT', cols[0], 114, 12, FD, GREY); text('TEACHER', cols[1], 114, 12, FD, GREY); text('REMARKS', cols[2], 114, 12, FD, GREY); text('GRADE', cols[3], 114, 12, FD, GREY, 'center');
  ctx.strokeStyle = RULE; ctx.lineWidth = 1.5;
  PERIODS.forEach((p, i) => {
    const y = 146 + i * 40, g = S.grades[i] || 'INC';
    ctx.beginPath(); ctx.moveTo(160, y + 14); ctx.lineTo(800, y + 14); ctx.stroke();
    fitText(p.subject, cols[0], y, 136, 19, FD, INK); fitText(p.teacher, cols[1], y, 160, 18, FH, INK); fitText(REMARK[g], cols[2], y, 250, 18, FH, BLUE);
    fitText(g, cols[3], y + 2, 50, 24, FD, g === 'INC' || g === 'F' || g === 'D' ? MARGIN : GREEN, 'center');
  });
  fitText('GPA  ' + S.gpa.toFixed(2), 166, 408, 180, 24, FD, INK); fitText('Score  ' + S.score, 480, 408, 220, 24, FD, INK, 'center');
  fitText(S.newBest ? 'New best score!' : 'Best  ' + bestOf(S.mode), 796, 408, 180, 19, FH, S.newBest ? MARGIN : GREY, 'right');
  if (two()) {
    const [a, b] = PL, mvp = a.pts === b.pts ? null : (a.pts > b.pts ? a : b);
    fitText(nameOf(a) + ' ' + a.pts + ' pts  ·  ' + nameOf(b) + ' ' + b.pts + ' pts' + (mvp ? '  ·  MVP: ' + nameOf(mvp) : '  ·  Perfect teamwork tie!'), 480, 436, 630, 18, FH, P_TXT[1], 'center');
  }
  const allDone = S.grades.filter(Boolean).length === NP;
  fitText(allDone ? (S.gpa >= 3.5 ? 'Honor Roll! You survived the whole school day.' : 'You made it past the last bell!') : 'Better luck tomorrow. The bus is leaving!', 480, two() ? 460 : 446, 630, 19, FH, '#55607a', 'center');
  ctx.restore();
  btn('continue', 360, 474, 240, 42, qualifies(S.mode, S.score) ? 'Save my score ▶' : 'Continue ▶', { primary: true, size: 18 });
}
function drawScores() {
  fitText('HIGH SCORES', 480, 58, 600, 38, FD, INK, 'center');
  fitText('Saved on this device', 480, 84, 400, 17, FH, GREY, 'center');
  btn('tab1', 300, 98, 170, 36, 'Story', { on: S.scoreTab === 1, size: 17 });
  btn('tab2', 490, 98, 170, 36, 'Two-Player', { on: S.scoreTab === 2, size: 17 });
  ctx.save(); ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 2.5; rr(110, 146, 740, 324, 8, true); ctx.restore();
  const cols = [140, 190, 420, 640, 720, 790];
  ['#', 'NAME', 'STUDENTS', 'SCORE', 'GPA', 'DATE'].forEach((h, i) => text(h, cols[i], 172, 12, FD, GREY, i >= 3 ? 'right' : 'left'));
  const list = SCORES[S.scoreTab];
  if (!list.length) fitText('No scores yet. Finish a school day to get on the board!', 480, 310, 640, 20, FH, GREY, 'center');
  list.forEach((e, i) => {
    const y = 200 + i * 26, hl = S.state === 'scores' && i === S.hl && S.scoreTab === S.mode;
    if (hl) { ctx.fillStyle = '#fff1b8'; ctx.fillRect(120, y - 18, 720, 24); }
    const col = i === 0 ? '#b07d00' : INK;
    text(String(i + 1), cols[0], y, 17, FD, col);
    fitText(e.name, cols[1], y, 220, 18, FH, col); fitText(e.chars + (e.diff === 'hard' ? ' · Difficult' : ''), cols[2], y, 200, 17, FH, e.diff === 'hard' ? MARGIN : GREY);
    fitText(String(e.score), cols[3], y, 90, 17, FD, col, 'right'); fitText(String(e.gpa), cols[4], y, 60, 17, FH, INK, 'right'); fitText(e.date || '', cols[5] + 40, y, 100, 16, FH, GREY, 'right');
  });
  fitText('← → switch tabs', 480, 494, 300, 16, FH, GREY, 'center');
  btn('back', 20, 484, 120, 40, '← Back', { size: 18 });
}
function overlayPause() {
  ctx.fillStyle = 'rgba(31,42,68,.55)'; ctx.fillRect(0, 0, W, H);
  note(330, 70, 300, 404, -.01);
  fitText('PAUSED', 480, 128, 240, 40, FD, INK, 'center');
  btn('resume', 380, 150, 200, 44, 'Resume', { primary: true });
  btn('opts', 380, 204, 200, 44, 'Options');
  btn('howto', 380, 258, 200, 44, 'How to Play');
  btn('full', 380, 312, 200, 44, isFull() ? 'Exit full screen' : 'Full screen');
  btn('quit', 380, 366, 200, 44, 'Quit to title');
  fitText('P or Esc to resume · F for full screen', 480, 444, 260, 15, FH, GREY, 'center');
}
function overlayConfirm() {
  ctx.fillStyle = 'rgba(31,42,68,.6)'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.fillStyle = '#fffdf4'; ctx.strokeStyle = INK; ctx.lineWidth = 3; rr(290, 170, 380, 200, 10, true); ctx.restore();
  fitText('Quit to the title screen?', 480, 214, 340, 26, FD, INK, 'center');
  paraFit('Your progress in this school day will be lost.', 480, 224, 330, 50, 19, FH, '#55607a', 'center');
  btn('no', 320, 300, 150, 46, 'Keep playing', { primary: true, size: 17 });
  btn('yes', 490, 300, 150, 46, 'Quit', { size: 17 });
}

function render() {
  UI = [];
  ctx.save();
  if (S.shake) ctx.translate(rand(-S.shake, S.shake), rand(-S.shake, S.shake));
  drawBackground(); PLAT.forEach(drawPlatform);
  if (['title', 'levels', 'diff', 'select', 'story', 'scores', 'stickers'].includes(S.state)) {
    ctx.fillStyle = 'rgba(247,249,252,.86)'; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ({ title: drawTitle, levels: drawLevels, diff: drawDiff, select: drawSelect, story: drawStory, scores: drawScores, stickers: drawStickers })[S.state]();
    if (S.confirm) overlayConfirm();
    drawToasts();
    return;
  }
  if (S.state === 'cut') { drawPlayers(); ctx.restore(); drawCut(); drawToasts(); return; }
  if (S.state === 'opening') { drawOpening(); ctx.restore(); drawToasts(); return; }
  if (S.state === 'closing') { drawClosing(); ctx.restore(); drawToasts(); return; }
  if (S.state === 'lvcut') { PERIODS[S.pi].draw(); drawPlayers(); drawLvcut(); ctx.restore(); drawToasts(); return; }
  if (S.state === 'outro') { drawOutro(); ctx.restore(); drawToasts(); return; }
  if (S.state === 'tut') {
    TUT.draw(); drawPlayers();
    for (const f of FX) { ctx.globalAlpha = Math.min(1, f.life / 20); if (f.kind === 'p') { ctx.fillStyle = f.color; circ(f.x, f.y, f.r); } else fitText(f.s, f.x, f.y, 200, 18, FD, f.color, 'center'); }
    ctx.globalAlpha = 1; ctx.restore(); TUT.hud(); if (TOUCH) drawTouch(); if (S.confirm) overlayConfirm(); drawToasts(); return;
  }
  const per = PERIODS[S.pi];
  per.draw();
  DOGS.forEach(drawDog);
  if (S.state === 'enter') drawEntrance(); else drawPlayers();
  for (const f of FX) { ctx.globalAlpha = Math.min(1, f.life / 20); if (f.kind === 'p') { ctx.fillStyle = f.color; circ(f.x, f.y, f.r); } else fitText(f.s, f.x, f.y, 200, 18, FD, f.color, 'center'); }
  ctx.globalAlpha = 1;
  if (per.top && !per.quiz) per.top();
  if (S.pi === 1 && ['play', 'intro', 'enter'].includes(S.state)) drawDark();
  if (S.reveal > 0 && S.state === 'play' && per.targets) drawReveal(per.targets());
  ctx.restore();
  if (per.hud && S.state !== 'report') per.hud();
  drawHUD();
  if (['play', 'intro', 'enter'].includes(S.state)) drawPowerChips();
  if (TOUCH && (S.state === 'play' || S.state === 'enter') && !S.paused && !S.confirm && !per.quiz) drawTouch();
  if (S.banner && S.state === 'play') {
    const b = S.banner; ctx.save(); ctx.globalAlpha = Math.min(1, b.life / 15);
    ctx.font = '24px ' + FD; const w = Math.min(860, ctx.measureText(b.s).width + 40);
    ctx.fillStyle = b.color; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(480 - w / 2, 108, w, 40, 8, true);
    fitText(b.s, 480, 129, w - 24, 24, FD, '#fff', 'center', 'middle'); ctx.restore();
  }
  if (per.quiz && S.state === 'play') per.top();
  if (S.state === 'intro') overlayIntro();
  else if (S.state === 'clear') overlayClear();
  else if (S.state === 'fail') overlayFail();
  else if (S.state === 'report') overlayReport();
  else if (S.paused) overlayPause();
  if (S.confirm) overlayConfirm();
  drawToasts();
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(100, now - last); last = now;
  const step = 1000 / 60 / OPT.speed; // game speed option slows the simulation, not the drawing
  while (acc >= step) { update(); acc -= step; }
  render(); requestAnimationFrame(frame);
}
// ---------- stars (1-3 per period, from your best grade) ----------
const starsFor = g => !g ? 0 : (g === 'A+' || g === 'A') ? 3 : g === 'B' ? 2 : 1;
const totalStars = () => [0, 1, 2, 3, 4, 5].reduce((a, i) => a + starsFor(LVBEST[i]), 0);
function starPath(r) { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r * .45 : r; ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } ctx.closePath(); }
function drawStarRow(cx, y, n, r = 9, anim) {
  for (let i = 0; i < 3; i++) {
    const on = i < n && (anim === undefined || anim > 14 + i * 12), pop = anim !== undefined && on ? Math.min(1, (anim - 14 - i * 12) / 8) : 1;
    ctx.save(); ctx.translate(cx + (i - 1) * r * 2.5, y); ctx.scale(on ? .6 + .4 * pop + (pop < 1 ? .3 : 0) : 1, on ? .6 + .4 * pop + (pop < 1 ? .3 : 0) : 1);
    starPath(r); ctx.fillStyle = on ? PENCIL : '#e3e7ef'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  }
}

// ---------- daily challenge: same layout and twist for everyone today ----------
function todayKey() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function hashStr(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const TWISTS = [{ id: 'clock', name: 'Short clock' }, { id: 'floaty', name: 'Floaty jumps' }, { id: 'dogs', name: 'Dog day' }, { id: 'double', name: 'Double points' }];
function daily() { const k = todayKey(), h = hashStr(k); return { key: k, seed: h, period: h % 6, twist: TWISTS[(h >>> 8) % TWISTS.length] }; }
let DAILY = {};
try { DAILY = JSON.parse(localStorage.getItem('lbs-daily') || '{}') || {}; } catch (e) { DAILY = {}; }
const twist = id => S.plan === 'daily' && S.dailyTwist === id;
const isSingle = () => S.plan === 'level' || S.plan === 'daily';

// ---------- character entrances: a short, silly arrival at the start of each period ----------
const ENTER_LINES = ['Not late! ...Probably.', 'Ow. Gravity is 9.8 m/s².', 'Ta-da! Thank you, thank you!', 'Nailed it. Totally meant that.'];
function entranceStep() {
  for (const pl of live()) {
    const d = S.cutT - pl.id * 14, fx = pl.x + pl.w / 2, fy = pl.y + pl.h;
    if (pl.ch === 0) { if (d === 26) tone(900, .25, 'sawtooth', .03, -600); if (d >= 26 && d < 44 && d % 3 === 0) burst(fx + 30, fy - 2, '#cfd8e6', 3, 2); }
    if (pl.ch === 1) { if (d === 30) tone(160, .1, 'square', .05); if (d === 46) { sfx.hit(); voice(1, 'hurt'); } }
    if (pl.ch === 2 && d === 36) { for (let i = 0; i < 7; i++) tone(1400 + (i % 3) * 140, .04, 'square', .025, 0, i * .07); voice(2, 'cheer', .1); }
    if (pl.ch === 3) { if (d === 24) voice(3, 'hurt'); if (d === 44) { voice(3, 'cheer'); burst(fx, fy, '#cfd8e6', 8, 2); } }
  }
}
function drawEntrance() {
  const B = PERIODS[NP - 1];
  for (const pl of live()) {
    const d = S.cutT - pl.id * 14, fx = pl.x + pl.w / 2, fy = pl.y + pl.h;
    if (d < 0) continue;
    let x = fx, y = fy, rot = 0; const o = { ...lookOf(pl), t: S.tick, face: 1 };
    if (pl.ch === 0) { // Caryl sprints in, overshoots and skids back
      if (d < 26) { x = -40 + (fx + 110) * (d / 26); o.moving = true; }
      else if (d < 44) { x = fx + 70 - 70 * ((d - 26) / 18); o.hurt = true; rot = -.25; }
      else o.wave = d > 50;
    } else if (pl.ch === 1) { // Rod falls from the ceiling, then his book lands on his head
      if (d < 30) { y = -20 + (fy + 20) * Math.pow(d / 30, 2); o.air = true; }
      o.hurt = d >= 46 && d < 76;
    } else if (pl.ch === 2) { // Amber spins into a spotlight and bows
      if (d < 70) { ctx.save(); ctx.fillStyle = 'rgba(255,240,170,.35)'; ctx.beginPath(); ctx.moveTo(fx - 18, 0); ctx.lineTo(fx + 18, 0); ctx.lineTo(fx + 46, fy); ctx.lineTo(fx - 46, fy); ctx.closePath(); ctx.fill(); ctx.restore(); }
      if (d < 36) o.face = Math.floor(d / 5) % 2 ? -1 : 1; else if (d < 50) rot = .35; else o.wave = true;
    } else { // Louie skates in, wipes out, flips and lands
      if (d < 24) { x = -40 + (fx + 40) * (d / 24); o.board = true; }
      else if (d < 44) { const u = (d - 24) / 20; rot = u * Math.PI * 2; y = fy - Math.sin(u * Math.PI) * 54; o.air = true; }
      else o.wave = d > 56;
      if (d >= 24 && d < 70) { ctx.save(); ctx.translate(fx + (d - 24) * 6, fy - 4 - Math.sin(Math.min(1, (d - 24) / 20) * Math.PI) * 30); ctx.rotate(d * .3); ctx.fillStyle = '#f28c28'; ctx.strokeStyle = INK; ctx.lineWidth = 2; rr(-16, -3, 32, 5, 2, true); ctx.restore(); }
    }
    ctx.save(); ctx.translate(x, y - 21); ctx.rotate(rot); ctx.translate(-x, -(y - 21)); drawKid(x, y, o); ctx.restore();
    if (pl.ch === 1 && d >= 30 && d < 46) drawAmmo('book', fx + 2, -20 + (fy - 40) * Math.pow((d - 30) / 16, 2), 1, d * .3);
    if (pl.ch === 1 && d >= 46 && d < 80) for (let k = 0; k < 3; k++) { const a = S.tick * .2 + k * 2.1; text('★', fx + Math.cos(a) * 14, fy - 52 + Math.sin(a) * 4, 12, FH, PENCIL, 'center'); }
    if (d > 52 && d < 116) B.bubble(nameOf(pl) + ': ' + ENTER_LINES[pl.ch], fx + 60, fy - 58 - pl.id * 46);
  }
}

// ---------- on-screen touch buttons (shown after the first touch) ----------
let TOUCH = false;
const TBTN = [{ k: 'left', x: 46, y: 440, r: 30, l: '◀' }, { k: 'right', x: 118, y: 440, r: 30, l: '▶' }, { k: 'down', x: 190, y: 446, r: 24, l: '▼' }, { k: 'dash', x: 770, y: 446, r: 26, l: 'PWR' }, { k: 'act', x: 836, y: 446, r: 26, l: 'ACT' }, { k: 'jump', x: 910, y: 436, r: 36, l: 'JUMP' }];
const touchHeld = {};
const touchBtnAt = (x, y) => TBTN.find(b => Math.hypot(x - b.x, y - b.y) <= b.r + 8);
function releaseTouch(e) { const k = touchHeld[e.pointerId]; if (k) { CTRL[0][k] = false; delete touchHeld[e.pointerId]; } }
window.addEventListener('pointerup', releaseTouch); window.addEventListener('pointercancel', releaseTouch);
function drawTouch() {
  const held = Object.values(touchHeld);
  for (const b of TBTN) { ctx.save(); ctx.globalAlpha = held.includes(b.k) ? .75 : .4; ctx.fillStyle = b.k === 'jump' ? PENCIL : '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 2; circ(b.x, b.y, b.r, true); ctx.globalAlpha = .9; fitText(b.l, b.x, b.y + 1, b.r * 1.6, b.r > 30 ? 16 : 14, FD, INK, 'center', 'middle'); ctx.restore(); }
}

// ---------- title screen notes (bottom left) ----------
function drawTitleNotes() {
  const notes = [
    { c: '#ffe66d', r: -.07, icon: 'trophy', top: 'BEST DAY', v: bestOf(1) ? String(bestOf(1)) : 'Go play!' },
    { c: '#f6a5c0', r: .05, icon: 'duo', top: 'BEST DUO', v: bestOf(2) ? String(bestOf(2)) : 'Grab a friend' },
    { c: '#bfe3f7', r: -.04, icon: 'sticker', top: 'STICKERS', v: stickerCount() + ' / ' + ACH.length },
    { c: '#c8f0c0', r: .06, icon: 'stars', top: 'STARS', v: totalStars() + ' / 18' }
  ];
  notes.forEach((n, i) => {
    const x = W - 72, y = 150 + i * 76, sway = OPT.calm ? 0 : Math.sin(S.tick * .03 + i * 1.3) * .025;
    ctx.save(); ctx.translate(x, y); ctx.rotate(n.r + sway);
    ctx.fillStyle = 'rgba(31,42,68,.18)'; ctx.fillRect(-44, -26, 96, 60);
    ctx.fillStyle = n.c; ctx.fillRect(-48, -30, 96, 60); ctx.fillStyle = 'rgba(0,0,0,.06)'; ctx.fillRect(-48, 20, 96, 10);
    ctx.fillStyle = 'rgba(242,236,214,.85)'; ctx.fillRect(-18, -36, 36, 12);
    if (n.icon === 'sticker') { ctx.save(); ctx.translate(-30, -12); starPath(7); ctx.fillStyle = MARGIN; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); }
    else if (n.icon === 'stars') { ctx.save(); ctx.translate(-30, -12); starPath(7); ctx.fillStyle = PENCIL; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore(); }
    else { ctx.save(); ctx.translate(-30, -12); ctx.scale(.75, .75); menuIcon(n.icon, 0, 0); ctx.restore(); }
    fitText(n.top, 8, -8, 66, 11, FD, '#55607a', 'center');
    fitText(n.v, 0, 15, 86, 18, FD, INK, 'center');
    ctx.restore();
  });
}

// ---------- manage data (Options → Manage data) ----------
function resetConfirm(btnEl, fn) {
  if (btnEl.dataset.armed === '1') { fn(); btnEl.dataset.armed = ''; renderData(); return; }
  btnEl.dataset.armed = '1'; const old = btnEl.textContent; btnEl.textContent = 'Click again to confirm';
  setTimeout(() => { if (btnEl.dataset.armed === '1') { btnEl.dataset.armed = ''; btnEl.textContent = old; } }, 3000);
}
const rmKey = k => { try { localStorage.removeItem(k); } catch (e) { /* storage blocked */ } };
function dataMsg(s) { $('dataMsg').textContent = s; }
function renderData() {
  const box = $('dataScores'); box.textContent = '';
  for (const m of [1, 2]) {
    const h = document.createElement('h4'); h.textContent = m === 1 ? 'Story Mode' : 'Two-Player Mode'; box.appendChild(h);
    if (!SCORES[m].length) { const p = document.createElement('p'); p.className = 'muted-ink'; p.textContent = 'No scores yet.'; box.appendChild(p); continue; }
    SCORES[m].forEach((en, i) => {
      const row = document.createElement('div'); row.className = 'data-row';
      const name = document.createElement('span'); name.className = 'data-name'; name.textContent = (i + 1) + '. ' + en.name + ' — ' + en.score;
      const acts = document.createElement('span'); acts.className = 'data-acts';
      const ren = document.createElement('button'); ren.type = 'button'; ren.className = 'btn small'; ren.textContent = 'Rename';
      ren.setAttribute('aria-label', 'Rename ' + en.name);
      ren.addEventListener('click', () => {
        const inp = document.createElement('input'); inp.className = 'rename'; inp.maxLength = 25; inp.value = en.name; inp.setAttribute('aria-label', 'New name for ' + en.name);
        const save = document.createElement('button'); save.type = 'button'; save.className = 'btn small primary'; save.textContent = 'Save';
        const done = () => { const v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 25); if (v) { en.name = v; saveScores(); dataMsg('Renamed to ' + v + '.'); } renderData(); };
        save.addEventListener('click', done); inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); done(); } if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); renderData(); } });
        row.replaceChildren(inp, save); inp.focus(); inp.select();
      });
      const del = document.createElement('button'); del.type = 'button'; del.className = 'btn small danger'; del.textContent = 'Delete';
      del.setAttribute('aria-label', 'Delete the score of ' + en.name);
      del.addEventListener('click', () => resetConfirm(del, () => { SCORES[m].splice(i, 1); saveScores(); dataMsg('Score deleted.'); }));
      acts.append(ren, del); row.append(name, acts); box.appendChild(row);
    });
  }
  const acts = $('dataActions'); acts.textContent = '';
  const items = [
    ['Delete saved Story day', SAVED ? 'Saved at Period ' + (SAVED.pi + 1) + '.' : 'Nothing saved right now.', () => { clearSave(); dataMsg('Saved day deleted.'); }],
    ['Reset stickers and outfits', stickerCount() + ' stickers, ' + outfitsOpen() + ' outfits unlocked.', () => { ACHV = {}; OUTFIT_SAVE = {}; rmKey('lbs-stickers'); rmKey('lbs-outfits'); dataMsg('Stickers and outfits reset.'); }],
    ['Reset level progress', 'Locks, best grades, stars and the tutorial.', () => { REACHED = 0; LVBEST = {}; tutDone = false; rmKey('lbs-reached'); rmKey('lbs-grades'); rmKey('lbs-tut'); dataMsg('Level progress reset.'); }],
    ['Clear daily challenge records', Object.keys(DAILY).length + ' days recorded.', () => { DAILY = {}; rmKey('lbs-daily'); dataMsg('Daily records cleared.'); }],
    ['Clear all high scores', (SCORES[1].length + SCORES[2].length) + ' scores saved.', () => { SCORES = { 1: [], 2: [], b: [] }; saveScores(); dataMsg('High scores cleared.'); }],
    ['Erase everything', 'All of the above, plus your options and key settings. The game reloads.', () => { ['lbs-save', 'lbs-stickers', 'lbs-outfits', 'lbs-reached', 'lbs-grades', 'lbs-tut', 'lbs-daily', 'lbs-scores', 'lbs-names', 'lbs-opts', 'lbs-keys', 'lbs-music'].forEach(rmKey); location.reload(); }]
  ];
  for (const [label, desc, fn] of items) {
    const row = document.createElement('div'); row.className = 'data-row';
    const t = document.createElement('span'); t.className = 'data-name'; const b1 = document.createElement('b'); b1.textContent = label; const sm = document.createElement('small'); sm.textContent = desc; t.append(b1, sm);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small danger'; b.textContent = label === 'Erase everything' ? 'Erase' : 'Reset';
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => resetConfirm(b, fn));
    row.append(t, b); acts.appendChild(row);
  }
}

applyOpts(); resetPlats();
requestAnimationFrame(frame);
})();
