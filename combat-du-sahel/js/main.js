// Flux du jeu : splash Maligames → menu → sélection → VS → combat.
import { CHARACTERS, ARENAS, loadCharacter, loadArena, loadLogo, loadPortraits, loadArenaThumbs } from './data.js';
import { Fight } from './engine.js';
import { initAudio, sfx, startMusic, stopMusic, audioSettings } from './audio.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const settings = Object.assign(
  { sound: true, music: true, vibrate: true, difficulty: 'normal', roundTime: 60 },
  JSON.parse(localStorage.getItem('cds-settings') || '{}'));
const saveSettings = () => localStorage.setItem('cds-settings', JSON.stringify(settings));
audioSettings.sound = settings.sound; audioSettings.music = settings.music;

let selectedChar = null, selectedArena = ARENAS[0], fight = null;
let opponent = null, announceTimer = null, ghostTimers = {};
const wins = JSON.parse(localStorage.getItem('cds-wins') || '{}');

function show(id) {
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + id));
  $('#rotate-hint').classList.toggle('hidden',
    !(id === 'fight' && innerHeight > innerWidth));
}
function loading(on) { $('#loader').classList.toggle('hidden', !on); }
function vibrate(ms) { if (settings.vibrate && navigator.vibrate) navigator.vibrate(ms); }

let portraits = {};
async function idleImg(charId) { return portraits[charId]; }

function statBar(label, v) {
  return `<span>${label}<span class="statbar"><i style="width:${Math.round(v)}%"></i></span></span>`;
}
function detailHTML(c) {
  return `<strong>${c.full.toUpperCase()}</strong> · ${c.empire} · Spécial : <strong>${c.special}</strong><br>${c.desc}
    <div class="stats">${statBar('Vie', c.hp - 55)}${statBar('Vitesse', c.speed * 16)}${statBar('Puissance', c.power * 62)}
    <span>Victoires : ${wins[c.id] || 0}</span></div>`;
}

async function buildCharGrid(gridEl, detailEl, onPick) {
  gridEl.innerHTML = '';
  for (const c of CHARACTERS) {
    const card = document.createElement('button');
    card.className = 'char-card'; card.dataset.id = c.id;
    card.innerHTML = `<img alt="${c.full}"><span>${c.name}</span>`;
    gridEl.appendChild(card);
    idleImg(c.id).then(src => { card.querySelector('img').src = src; });
    card.addEventListener('click', () => {
      initAudio(); sfx.ui();
      gridEl.querySelectorAll('.char-card').forEach(x => x.classList.toggle('selected', x === card));
      detailEl.innerHTML = detailHTML(c);
      onPick(c);
    });
  }
}

async function buildArenaGrid() {
  const grid = $('#arena-grid'); grid.innerHTML = '';
  for (const a of ARENAS) {
    const card = document.createElement('button');
    card.className = 'arena-card' + (a === selectedArena ? ' selected' : '');
    card.innerHTML = `<img alt="${a.name}"><span>${a.name}<br><small>${a.sub}</small></span>`;
    grid.appendChild(card);
    loadArenaThumbs().then(d => { card.querySelector('img').src = d[a.id]; });
    card.addEventListener('click', () => {
      initAudio(); sfx.select(); selectedArena = a;
      grid.querySelectorAll('.arena-card').forEach(x => x.classList.toggle('selected', x === card));
    });
  }
}

function announce(text) {
  const el = $('#announce');
  el.textContent = text;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => el.classList.remove('show'), 1150);
}
function setHp(side, frac) {
  const fill = $('#hp-' + side), ghost = $('#hp-ghost-' + side);
  fill.style.transform = `scaleX(${frac})`;
  fill.classList.toggle('low', frac < 0.28);
  clearTimeout(ghostTimers[side]);
  ghostTimers[side] = setTimeout(() => {
    ghost.style.transition = 'transform .7s ease';
    ghost.style.transform = `scaleX(${frac})`;
  }, 450);
}
function updateHud(h) {
  setHp('p1', h.hp1); setHp('p2', h.hp2);
  $('#energy-p1').style.width = h.meter1 + '%';
  $('#energy-p2').style.width = h.meter2 + '%';
  document.querySelector('.energy-left').classList.toggle('ready', h.meter1 >= 100);
  $('#energy-label-p1').textContent = h.meter1 >= 100 ? 'SPÉCIAL PRÊT !' : '';
  $('#hud-timer').innerHTML = `<span>${h.timer}</span>`;
  for (const [id, n] of [['#pips-p1', h.wins1], ['#pips-p2', h.wins2]]) {
    [...$(id).children].forEach((pip, i) => pip.classList.toggle('won', i < n));
  }
}

async function startMatch() {
  loading(true);
  opponent = CHARACTERS.filter(c => c !== selectedChar)[
    Math.floor(Math.random() * (CHARACTERS.length - 1))];
  const [a1, a2, arena] = await Promise.all([
    loadCharacter(selectedChar.id), loadCharacter(opponent.id), loadArena(selectedArena.id)]);
  // Écran VS
  $('#vs-img-p1').src = a1.idle; $('#vs-img-p2').src = a2.idle;
  $('#vs-name-p1').textContent = selectedChar.name;
  $('#vs-name-p2').textContent = opponent.name;
  $('#vs-empire-p1').textContent = selectedChar.empire;
  $('#vs-empire-p2').textContent = opponent.empire;
  $('#vs-arena').textContent = 'ARÈNE : ' + selectedArena.name;
  loading(false); show('vs'); sfx.select(); vibrate(40);
  await new Promise(r => setTimeout(r, 2100));

  $('#hud-name-p1').textContent = selectedChar.name;
  $('#hud-name-p2').textContent = opponent.name;
  $('#hud-portrait-p1').src = portraits[selectedChar.id]; $('#hud-portrait-p2').src = portraits[opponent.id];
  $('#pause-overlay').classList.add('hidden');
  $('#end-overlay').classList.add('hidden');
  show('fight');
  if (fight) fight.destroy();
  fight = new Fight($('#gl'), {
    p1: selectedChar, p2: opponent, arenaAssets: arena,
    charAssets: { p1: a1, p2: a2 },
    difficulty: settings.difficulty, roundTime: settings.roundTime,
    callbacks: {
      onHud: updateHud,
      onAnnounce: announce,
      onSpecial(def) {
        const banner = $('#special-banner');
        $('#special-img').src = (def === selectedChar ? a1 : a2).special;
        $('#special-name').textContent = def.name;
        $('#special-move').textContent = def.special;
        banner.classList.add('show');
        setTimeout(() => banner.classList.remove('show'), 1250);
      },
      onEvent(name) {
        if (sfx[name]) sfx[name]();
        if (['punch', 'kick'].includes(name)) vibrate(28);
        if (name === 'special') vibrate([40, 40, 90]);
        if (name === 'ko') vibrate(220);
      },
      onEnd(winnerDef, playerWon) {
        if (playerWon) {
          wins[selectedChar.id] = (wins[selectedChar.id] || 0) + 1;
          localStorage.setItem('cds-wins', JSON.stringify(wins));
        }
        $('#end-img').src = (playerWon ? a1 : a2).special;
        $('#end-title').textContent = playerWon ? 'VICTOIRE !' : 'DÉFAITE';
        $('#end-sub').textContent = playerWon
          ? `${selectedChar.full} triomphe à ${selectedArena.name}. Victoires : ${wins[selectedChar.id]}`
          : `${opponent.full} remporte le combat à ${selectedArena.name}. La revanche t'attend.`;
        setTimeout(() => $('#end-overlay').classList.remove('hidden'), 900);
      },
    },
  });
  fight.pushHud();
  startMusic();
}
function quitFight() {
  if (fight) { fight.destroy(); fight = null; }
  stopMusic(); show('menu');
}

// Navigation
$$('[data-go]').forEach(b => b.addEventListener('click', () => {
  initAudio(); sfx.ui(); show(b.dataset.go);
}));
$('#screen-splash').addEventListener('click', () => {
  initAudio(); sfx.select(); show('menu'); startMusic();
});
$('#btn-fight').addEventListener('click', () => { initAudio(); startMatch(); });
$('#btn-pause').addEventListener('click', () => {
  if (!fight) return; fight.setPaused(true);
  $('#pause-overlay').classList.remove('hidden');
});
$('#btn-resume').addEventListener('click', () => {
  $('#pause-overlay').classList.add('hidden'); fight?.setPaused(false);
});
$('#btn-quit').addEventListener('click', quitFight);
$('#btn-rematch').addEventListener('click', startMatch);
$('#btn-change').addEventListener('click', () => { quitFight(); show('select'); });
$('#btn-home').addEventListener('click', quitFight);

// Paramètres
function bindSettings() {
  const map = [['#set-sound', 'sound'], ['#set-music', 'music'], ['#set-vibrate', 'vibrate']];
  for (const [sel, key] of map) {
    const el = $(sel); el.checked = settings[key];
    el.addEventListener('change', () => {
      settings[key] = el.checked; saveSettings();
      audioSettings.sound = settings.sound; audioSettings.music = settings.music;
      if (key === 'music') settings.music ? startMusic() : stopMusic();
    });
  }
  for (const [sel, key, num] of [['#set-difficulty', 'difficulty', false], ['#set-time', 'roundTime', true]]) {
    const seg = $(sel);
    seg.querySelectorAll('button').forEach(b => {
      b.classList.toggle('on', String(settings[key]) === b.dataset.v);
      b.addEventListener('click', () => {
        settings[key] = num ? Number(b.dataset.v) : b.dataset.v; saveSettings();
        seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        initAudio(); sfx.ui();
      });
    });
  }
}

// Contrôles tactiles
$$('.tc').forEach(btn => {
  const key = btn.dataset.key;
  const on = e => {
    e.preventDefault(); initAudio();
    btn.classList.add('pressed');
    if (!fight) return;
    if (['left', 'right', 'block'].includes(key)) fight.setHeld(key, true);
    else fight.press(key);
  };
  const off = e => {
    e.preventDefault(); btn.classList.remove('pressed');
    if (fight && ['left', 'right', 'block'].includes(key)) fight.setHeld(key, false);
  };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('contextmenu', e => e.preventDefault());
});

// Clavier
const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'block',
  ArrowUp: 'jump', KeyA: 'punch', KeyS: 'kick', KeyD: 'special', Space: 'jump' };
addEventListener('keydown', e => {
  if (e.code === 'Escape' && fight) {
    const paused = $('#pause-overlay').classList.contains('hidden');
    fight.setPaused(paused);
    $('#pause-overlay').classList.toggle('hidden', !paused);
    return;
  }
  const action = KEYMAP[e.code];
  if (!action || !fight || e.repeat) return;
  e.preventDefault(); initAudio();
  if (['left', 'right', 'block'].includes(action)) fight.setHeld(action, true);
  else fight.press(action);
});
addEventListener('keyup', e => {
  const action = KEYMAP[e.code];
  if (action && fight && ['left', 'right', 'block'].includes(action)) fight.setHeld(action, false);
});

// Manette (polling léger)
let padPrev = [];
setInterval(() => {
  if (!fight || fight.paused) return;
  const pad = navigator.getGamepads?.()[0];
  if (!pad) return;
  const axis = pad.axes[0] || 0;
  fight.setHeld('left', axis < -0.4 || !!pad.buttons[14]?.pressed);
  fight.setHeld('right', axis > 0.4 || !!pad.buttons[15]?.pressed);
  fight.setHeld('block', !!pad.buttons[6]?.pressed || !!pad.buttons[13]?.pressed);
  const map = [[0, 'jump'], [2, 'punch'], [1, 'kick'], [3, 'special']];
  for (const [i, action] of map) {
    const now = !!pad.buttons[i]?.pressed;
    if (now && !padPrev[i]) fight.press(action);
    padPrev[i] = now;
  }
}, 50);

addEventListener('resize', () => {
  fight?.resize();
  $('#rotate-hint').classList.toggle('hidden',
    !($('#screen-fight').classList.contains('active') && innerHeight > innerWidth));
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && fight && !fight.paused) {
    fight.setPaused(true);
    $('#pause-overlay').classList.remove('hidden');
  }
});

// Démarrage
(async () => {
  bindSettings();
  portraits = await loadPortraits();
  const logo = await loadLogo();
  $('#splash-logo').src = logo;
  const arena = await loadArena('kirina');
  document.querySelector('.menu-bg').style.backgroundImage = `url(${arena.bg})`;
  await buildCharGrid($('#select-grid'), $('#select-detail'), c => {
    selectedChar = c; $('#btn-fight').disabled = false;
  });
  await buildCharGrid($('#gallery-grid'), $('#gallery-detail'), () => {});
  await buildArenaGrid();
  // Présélection : Soundiata
  document.querySelector('#select-grid .char-card')?.click();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
