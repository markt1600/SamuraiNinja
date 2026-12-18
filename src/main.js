/* ZAN — the game: ladder, duel flow, camera, HUD. */
import * as THREE from 'three';
import * as G from 'zan/gfx';
import { Fighter, Duel, AI, MIRROR, T } from 'zan/duel';
import { Condition } from './contact.js?v=v82';
import * as Input from 'zan/input';
import { sfx } from 'zan/audio';
import * as Replay from 'zan/replay';

const $ = id => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const LADDER = [
  { name: 'Genta', style: 'power', title: 'the Ox', blurb: 'Strong, slow to think. He cuts from where his blade already sits.',
    look: { gi: 0xc28a2a, hakama: 0x4d3524, pattern: 'check', crest: 0x2a1a0c, hat: 'bald', build: [1.3, 1.07], bareArms: true, blade: [1.05, 1.7], obi: 0xe9e2d0, skin: 0xd9b38c }, bare: true,
    ai: { react: .36, block: .34, parry: .02, dodge: 0, aggr: .42, mix: .15, feint: 0, thrust: .08, track: .15, punish: .3 } },
  { name: 'Oharu', style: 'counter', title: 'the Reed', blurb: 'She waits for you to miss. Do not swing at air.',
    look: { gi: 0x6f9460, hakama: 0xd9d0b8, hat: 'kasa', pattern: 'wave', crest: 0xe9e4d6, build: [.88, .9], obi: 0x2f4a2c },
    ai: { react: .3, block: .56, parry: .14, dodge: .1, aggr: .26, mix: .4, feint: .04, thrust: .14, track: .45, punish: .85 } },
  { name: 'Jubei', style: 'deceptive', title: 'the Crow', blurb: 'Half of what he shows you is a lie. Parry the cut, not the shoulder.',
    look: { gi: 0x2f55a0, hakama: 0x8e9bb4, pattern: 'stripe', crest: 0xe9e4d6, obi: 0x15120f, hat: 'long', build: [.92, 1.1] },
    ai: { react: .27, block: .55, parry: .12, dodge: .1, aggr: .6, mix: .6, feint: .4, thrust: .18, track: .5, punish: .6 } },
  { name: 'Kaede', style: 'point', title: 'the Needle', blurb: 'She fights from a long measure and her point comes straight.',
    look: { gi: 0x9c2f58, hakama: 0x1a1418, hat: 'jingasa', pattern: 'dots', crest: 0xe9c46a, obi: 0xe9c46a, tails: 0xe9c46a, blade: [1.28, .8], build: [.95, 1.02] },
    ai: { react: .23, block: .6, parry: .2, dodge: .2, aggr: .62, mix: .7, feint: .18, thrust: .48, track: .6, punish: .8, range: 2.5 } },
  { name: 'Shiro', title: 'the White Death', blurb: 'The master of this shrine does not fight alone. Kuro, his shadow, circles behind you.',
    second: { name: 'Kuro', title: 'the Shadow', look: { gi: 0x1d1d22, hakama: 0x0f0f12, hat: 'hood', saya: 0x111114, coat: 0x17171b, obi: 0x5a1010, tails: 0x5a1010, build: [1.06, .98] },
      ai: { react: .33, block: .4, parry: .04, dodge: .05, aggr: .38, mix: .35, feint: .05, thrust: .12, track: .3, punish: .35 } },
    look: { gi: 0xeae5db, hakama: 0xcdc6b8, hair: 0xe4e4e0, hat: 'long', build: [1, 1.12], saya: 0x8e1c1c, grip: 0x8e1c1c, pattern: 'bloom', obi: 0x8e1c1c, coat: 0xf3efe6, crest: 0xb3261e },
    ai: { react: .22, block: .58, parry: .2, dodge: .12, aggr: .6, mix: .75, feint: .25, thrust: .22, track: .65, punish: .8 } },
];
const PLAYER = { name: 'You', look: { gi: 0x24262f, hakama: 0x14151a, band: G.BLOOD, tails: G.BLOOD, crest: 0xe9e4d6, obi: 0x8e1c1c } };

const game = { state: 'menu', stage: 0, t: 0, time: 0, endT: 0, won: false, hintT: 0 };
let player, enemy, duel, ai, foes = [];
const { camera } = G.init($('c'));
Input.init($('c'));
const camPos = new THREE.Vector3(0, 3, 9), camLook = new THREE.Vector3(0, 1.2, 0);
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _p = new THREE.Vector3(), _l = new THREE.Vector3(), _m = new THREE.Vector3();

/* ---------- flow ---------- */
const modes = {
  Ladder: 'Five duels, ending with two opponents. The lightest injury heals between fights.',
  Realism: 'Minimal displays. Only physical steel contact stops a cut. Serious injuries persist through all five duels.',
  Cinematic: 'Bolder blood strokes, longer impact pauses and a slow-motion finish across five duels.',
  Survival: 'Face an endless succession of rivals. Blood loss and open wounds carry into every new round.',
  Dojo: 'Choose a partner and practise without lasting injuries. Press R for a fresh exchange.',
  Battlefield: 'Four swordsmen, each fighting for themselves. Q or Tab switches target. Be the last standing.',
  Ronin: 'Travel through five districts. Earn coins and reputation, change equipment and decide when to rest.'
};
const grounds = ['snow','bamboo','village','temple','moon'];
const equipment = {standard:[1,1], long:[1.19,1.1], kote:[.96,1]};
const campaign = () => game.mode === 'Ronin';
const practice = () => game.mode === 'Dojo';
const survival = () => game.mode === 'Survival';
const battlefield = () => game.mode === 'Battlefield';
const lastStage = () => !survival() && (battlefield() || practice() || game.stage === 4);
function selectMode(name) {
  game.mode = name;
  for (const button of $('choices').children) button.setAttribute('aria-pressed',button.dataset.name === name);
  $('mode-info').textContent = modes[name];
  $('training').hidden = !practice(); $('loadout').hidden = !campaign();
  $('m-go').textContent = practice() ? 'Begin training' : campaign() ? 'Begin journey' : 'Draw sword';
}
Object.keys(modes).forEach((name,i) => {
  const b = document.createElement('button');
  b.dataset.name = name; b.innerHTML = '<span>0' + (i + 1) + '</span>' + name;
  b.onclick = () => selectMode(name); $('choices').append(b);
});
$('gear').innerHTML = $('kit').innerHTML;
$('ring-e3').innerHTML = $('ring-e').innerHTML;
function setGround(name) { G.setArena(name); sfx.arena(name); }
$('ground').onchange = () => setGround($('ground').value);
for (const name of ['music','combat','voices','environment']) {
  const label=document.createElement('label');
  label.textContent=name;
  const slider=document.createElement('input'), value=document.createElement('output');
  slider.type='range'; slider.min=0; slider.max=100; slider.value=sfx.mix[name];
  slider.id='volume-'+name; value.value=slider.value+'%';
  slider.oninput=()=>{sfx.configure(name,+slider.value); value.value=slider.value+'%';};
  label.append(value,slider); $('sound').querySelector('.levels').append(label);
}
const notes={
  realistic:'Natural levels with room reflections matched to the ground.',
  cinematic:'Stronger impacts, a fuller score and a deeper slow-motion effect.',
  authentic:'Music off. Listen for footsteps, breathing and the movement of steel.'
};
$('profile').value=sfx.mix.profile; $('profile-note').textContent=notes[sfx.mix.profile];
$('profile').onchange=()=>{sfx.configure('profile',$('profile').value);$('profile-note').textContent=notes[sfx.mix.profile];};
$('headphones').checked=sfx.mix.headphones;
$('headphones').onchange=()=>sfx.configure('headphones',$('headphones').checked);
let demo;
$('listen').onclick=()=>{
  if(!sfx.boot()) { $('sound-test').textContent='Audio unavailable'; return; }
  clearTimeout(demo);
  const cue=i=>{
    $('sound-test').textContent=['Left','Right','Behind'][i]||'';
    if(i===3)return;
    sfx.demo(i); demo=setTimeout(()=>cue(i+1),960);
  };
  cue(0);
};
$('sound').ontoggle=()=>{if($('sound').open)$('sound').scrollIntoView({block:'nearest'});};
selectMode('Ladder');

function newEnemy(i, alone) {
  foes.forEach(f => f.fig.dispose());
  const defs = battlefield() && !alone ? [LADDER[0], LADDER[2], LADDER[3]] : [LADDER[i]];
  if (LADDER[i].second && !alone && !survival()) defs.push(LADDER[i].second);
  foes = defs.map(d => new Fighter(d, false)); enemy = foes[0];
  const minds = defs.map(d => new AI(d.ai)); ai = minds[0];
  return minds;
}
function startLadder() {
  game.stage = 0; game.rep = 0; game.coins = 0;
  game.gear = campaign() ? $('kit').value : 'standard';
  game.ground = $('ground').value; game.history = {};
  Input.reset(); document.activeElement?.blur();
  startDuel();
}
function startDuel(keep = [], blood = 1) {
  clearMessages();
  Input.reset(); Input.state.fighting=false;
  if (player) player.fig.dispose();
  const level = game.stage % LADDER.length;
  const ground = campaign() ? grounds[(grounds.indexOf(game.ground) + level) % grounds.length] : game.ground;
  clearTimeout(demo); $('sound-test').textContent=''; setGround(ground);
  const look = { ...PLAYER.look, blade:equipment[game.gear], kote:game.gear === 'kote' };
  player = new Fighter({ ...PLAYER, look }, true);
  const ais = newEnemy(level);
  player.reset(0, 2.3, Math.PI);
  foes.forEach((f,k) => {
    if (battlefield()) {
      const a = (k+1)*Math.PI/2;
      f.reset(3.1*Math.sin(a),3.1*Math.cos(a),a+Math.PI);
    } else f.reset(foes.length > 1 ? (k ? 1.7 : -1.7) : 0, -2.3, 0);
  });
  player.condition = new Condition(keep); player.condition.blood = blood;
  if (keep.length) {
    player.fig.update(0);
    for(const w of player.condition.wounds) if(w.local) {
      w.point=player.fig.markWound({part:w.part,point:player.pos,direction:new THREE.Vector3(1,0,0)},w);
    }
  }
  game.woundsIn = keep.map(w => ({...w})); game.bloodIn = blood;
  duel = new Duel(player, foes, ais, onEvent, {mode:game.mode, drill:$('drill').value,
    ground, history:game.history, reputation:game.rep});
  game.state = 'intro'; game.t = 0; game.finish = game.mercy = false; game.bowed = false; Replay.reset(); show('replay', false); G.look.kill = 0; G.look.dim = 0;
  const d = LADDER[level];
  $('card-n').textContent = game.mode + (practice() || battlefield() ? '' : '   /   ' + (game.stage + 1) + (survival() ? '' : ' of 5'));
  $('card-seal').textContent = ['一', '二', '三', '四', '五'][level];
  $('card-name').textContent = battlefield() ? 'Last standing' : practice() ? $('drill').selectedOptions[0].text : d.name + ', ' + d.title + (foes.length > 1 ? ' with Kuro' : '');
  $('card-blurb').textContent = battlefield() || practice() ? modes[game.mode] : d.blurb;
  show('card', true); show('menu', false); show('verdict', false); show('hud', true); show('prompt', false);
  document.body.classList.remove('ended'); document.body.classList.toggle('two', foes.length > 1);
  document.body.classList.toggle('minimal', game.mode === 'Realism');
  $('menu-back').hidden = false; $('camp').hidden = true;
  sfx.music('intro'); sfx.taiko(.7); camSnap = true; hud();
}
function clearMessages() {
  $('slash').classList.remove('go');
  $('koe').replaceChildren();
  $('msg').className=''; sayT=0;
}
function menu() {
  if (game.state === 'menu') return;
  clearMessages();
  if (document.pointerLockElement) document.exitPointerLock();
  Input.state.fighting = false; Input.reset(); Replay.reset();
  game.state = 'menu'; game.t = 0; duel = null; camSnap = true;
  for (const id of ['verdict','prompt','replay','card','hud']) show(id,false);
  $('menu-back').hidden = true; $('status').textContent = ''; $('msg').className = '';
  document.body.classList.remove('minimal','ended','two');
  G.look.dim = G.look.kill = 0; setGround($('ground').value);
  player.fig.dispose(); player = new Fighter(PLAYER,true); newEnemy(4,true);
  poseMenu(); show('menu',true); sfx.music('menu');
}
$('menu-back').onclick = $('v-menu').onclick = menu;
addEventListener('keydown', e => {
  if (e.code === 'Escape') menu();
  if (e.code === 'KeyR' && practice() && game.state === 'fight') startDuel();
});
function onEvent(type, who, extra) {
  const mine = who === player;
  if (type === 'trapped') say(mine ? 'Blade caught · step back' : 'Blade caught');
  if (type === 'slip') say(mine ? 'Lost footing' : who.name + ' slips');
  if (SFX[type] && !(type === 'over' && who.mercy)) pop(SFX[type], (type === 'over' ? who.loser : who || player).fig.chest, type === 'over' || type === 'down' ? 'big red' : type === 'wound' || type === 'sever' ? 'red' : type === 'whiff' || type === 'evade' || type === 'block' ? 'small' : '');
  if (type === 'parry') say(mine ? 'Parry' : 'Parried', mine ? 'good' : 'bad');
  else if (type === 'bind') say('Bind — drive forward', '', 1.2);
  else if (type === 'clinch') { const me = who === player; say(({ throw: me ? 'Thrown down' : 'You are thrown', pommel: me ? 'Pommel strike' : 'Struck by the pommel', kick: me ? 'Kick' : 'Kicked back', shove: me ? 'Shoved off' : 'Shoved back' })[extra], me ? 'good' : 'bad'); }
  else if (type === 'down') { say(who.name + ' falls', 'good', 1.6); const sl = $('slash'); sl.classList.remove('go'); void sl.offsetWidth; sl.classList.add('go'); }
  else if (type === 'broken') say(mine ? 'Your guard is broken' : 'Guard broken — strike now', mine ? 'bad' : 'good', 1.6);
  else if (type === 'wound') say(who.name + ' · ' + who.lastWound.label, mine ? 'bad' : 'good');
  else if (type === 'evade') say(mine ? 'Slipped' : 'Evaded');
  else if (type === 'yield') say(mine ? 'You fall to your knees' : who.name + ' yields', mine ? 'bad' : 'good', 2);
  else if (type === 'over') {
    game.state = 'end'; game.endT = 0; $('msg').className = ''; sayT = 0; game.won = who.victor === player && !who.draw; show('prompt', false); sfx.music('after');
    Input.state.fighting = false; if (document.exitPointerLock) document.exitPointerLock();
    document.body.classList.add('ended');
    if (!who.mercy) { const sl = $('slash'); sl.classList.remove('go'); void sl.offsetWidth; sl.classList.add('go'); }
  }
}
function slash() { const sl = $('slash'); sl.classList.remove('go'); void sl.offsetWidth; sl.classList.add('go'); }
function verdict() {
  game.state = 'verdict'; $('menu-back').hidden = true; $('status').textContent = '';
  const last = lastStage(), {mercy,draw} = duel.over;
  const next = game.won && !last;
  $('v-title').textContent = draw ? 'Mutual fall' : practice() ? 'Practice complete' :
    game.won ? last ? 'Victory' : mercy ? 'Mercy' : 'Duel won' : 'Defeat';
  let result = draw ? 'Both fighters succumbed to their wounds.' :
    game.won ? mercy ? 'You spared your opponent.' : 'You held the ground.' : duel.over.victor.name + ' prevailed.';
  if (campaign() && game.won) {
    game.coins += mercy ? 1 : 2; game.rep += mercy ? 3 : 1;
    result += ' Reputation ' + game.rep + ' · ' + game.coins + ' coins.';
    $('rest').options[1].disabled = game.coins < 2;
    $('rest').value = 'dress'; $('gear').value = game.gear;
  }
  if (survival()) result = 'Rounds survived · ' + (game.stage + Number(game.won)) + '   /   Blood remaining · ' + Math.round(player.condition.blood*100) + '%';
  if (practice()) result = 'Hits landed · ' + duel.score.hits + '   /   Parries · ' + duel.score.parries;
  if (next && player.wounds) result += ' Wounds · ' + player.wounds;
  $('camp').hidden = !campaign() || !next;
  $('v-sub').textContent = result;
  $('v-go').textContent = next ? 'Continue' : practice() ? 'Train again' : 'Begin again';
  $('v-retry').style.display = !game.won && !survival() && !practice() ? '' : 'none';
  show('verdict', true); show('hud', false); if (game.won) sfx.victory(); else sfx.death();
}
function proceed(retry) {
  sfx.boot();
  if (game.state === 'menu') return startLadder();
  if (game.state !== 'verdict') return;
  if (!game.won && retry) return startDuel(game.woundsIn,game.bloodIn);
  if (!game.won || lastStage()) return startLadder();
  game.stage++;
  if (survival()) return startDuel(player.condition.wounds.map(w => ({...w,point:null})), player.condition.blood);
  if (game.mode === 'Realism') return startDuel(player.condition.wounds.map(w => ({...w,point:null,rate:0,external:0})), Math.min(1,player.condition.blood+.12));
  if (campaign()) {
    game.gear = $('gear').value;
    if ($('rest').value === 'sleep' && game.coins >= 2) { game.coins -= 2; return startDuel(); }
  }
  startDuel(player.condition.treated());
}
$('m-go').onclick = () => proceed(); $('v-go').onclick = () => proceed(); $('v-retry').onclick = () => proceed(true);

/* ---------- HUD ---------- */
/* lettered sound effects: katakana where the device can draw it, Latin where it cannot */
const KANA = (() => {
  try {                                    // draw a kana and an unassigned glyph: the same picture, or none, means no Japanese font
    const ink = ch => { const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d', { willReadFrequently: true }); x.font = '30px sans-serif'; x.textBaseline = 'top'; x.fillText(ch, 4, 4); return Array.from(x.getImageData(0, 0, 40, 40).data.filter((v, i) => i % 4 === 3)).join(''); };
    const a = ink('ザ'), b = ink('\uE000'); return /[1-9]/.test(a) && a !== b;
  } catch (_) { return false; }
})();
const SFX = KANA
  ? { parry: 'ガキィン', block: 'ガッ', bind: 'ギリギリ', wound: 'ザシュッ', broken: 'グラッ', evade: 'ヒュッ', whiff: 'スカッ', clinch: 'ドカッ', sever: 'ブシャッ', yield: 'ガクッ', down: 'ズバァッ', over: 'ズバァッ' }
  : { parry: 'KLANG!', block: 'TOK', bind: 'GRRK', wound: 'SLASH!', broken: 'CRACK', evade: 'FWIP', whiff: 'WHIFF', clinch: 'THUD!', sever: 'SPLAT', yield: 'UGH', down: 'ZAN!', over: 'ZAN!' };
if (!KANA) document.documentElement.classList.add('latin');
/** a drawn sound effect, lettered beside the action */
function pop(text, at, cls) {
  _p.copy(at).project(camera); if (_p.z > 1) return;
  const e = document.createElement('div'); e.className = 'koe ' + cls; e.textContent = text;
  const side = Math.random() < .5 ? -1 : 1;
  e.style.left = ((_p.x * .5 + .5) * innerWidth + side * (60 + Math.random() * 70)) + 'px'; e.style.top = ((-_p.y * .5 + .5) * innerHeight - 40 - Math.random() * 60) + 'px';
  e.style.setProperty('--r', (side * (6 + Math.random() * 10)) + 'deg');
  $('koe').appendChild(e); setTimeout(() => e.remove(), 900);
}
let dizzyT = 0;
function show(id, on) { $(id).classList.toggle('on', !!on); }
let sayT = 0;
function say(text, cls = '', hold = 1.1) { const m = $('msg'); m.textContent = text; m.className = 'on ' + cls; sayT = hold; }
function condition(el, f) {
  const c = f.condition, parts = [];
  if (!f.alive) parts.push('Fallen');
  else if (f.state === 'kneel') parts.push('Unable to fight');
  else {
    if (c.arm > .15) parts.push('Weak grip');
    if (c.leg > .15) parts.push('Limping');
    if (c.head > .2) parts.push('Dazed');
    if (c.chest > .2) parts.push('Winded');
    if (c.abdomen > .2) parts.push('Abdominal wound');
    if (c.rate - c.external > 12) parts.push('Internal bleeding');
    else if (c.rate > 0) parts.push(c.rate > 20 ? 'Heavy bleeding' : 'Bleeding');
    if (c.blood < .8) parts.push('Fading');
    else if(c.shock>.5) parts.push('Unsteady');
    if (!parts.length && f.wounds) parts.push('Bandaged');
  }
  const text = parts.join(' · ');
  if (el.textContent !== text) el.textContent = text;
}
function ring(el, f, foe, mirror) {
  _p.copy(f.fig.neckW); _p.y += .51 * f.fig.root.scale.y; _p.project(camera);
  const vis = _p.z < 1 && f.alive && f.state !== 'kneel' && (game.state === 'fight' || game.state === 'intro');
  el.style.display = vis ? '' : 'none'; if (!vis) return;
  const d = camera.position.distanceTo(f.fig.chest), ppm = innerHeight / (2 * Math.tan(camera.fov * Math.PI / 360) * d);
  const s = Math.min(.53, Math.max(.28, (mirror ? .21 : .17) * ppm / 70.8));
  el.style.transform = `translate(${(_p.x * .5 + .5) * innerWidth}px,${(-_p.y * .5 + .5) * innerHeight}px) translate(-50%,-50%) scale(${s})`;
  const line = f.state === 'windup' && f.atk ? f.atk.dir : f.stance;
  const st = mirror ? MIRROR[line] : line, w = f.state === 'windup' && f.atk ? f.atk : null;
  const now = w && f.dur - f.t < T.parry;
  let cls = 'ring ' + st + (f.guard ? ' guard' : '') + (w ? (w.thrust ? ' thrust' : ' atk') : '') + (now ? ' now' : '') + (f.state === 'broken' ? ' broken' : '') + (mirror ? ' foe' : '');
  if (el._c !== cls) { el.className = cls; el._c = cls; }
}
function hud() {
  const nm = enemy.def.name + ' ' + enemy.def.title, en = $('e-name'); if (en.textContent !== nm) en.textContent = nm;
  $('p-post').style.width = player.posture + '%'; $('e-post').style.width = enemy.posture + '%';
  $('p-post').classList.toggle('hot', player.posture > 70); $('e-post').classList.toggle('hot', enemy.posture > 70);
  condition($('p-pips'), player); condition($('e-pips'), enemy);
  ring($('ring-p'), player, enemy, false);
  ['ring-e','ring-e2','ring-e3'].forEach((id,i) => {
    const el = $(id);
    if (!foes[i]) { el.style.display = 'none'; return; }
    ring(el,foes[i],player,true); el.classList.toggle('dim',foes[i] !== enemy);
  });
  const info = $('status');
  info.textContent = game.state !== 'fight' ? '' : practice() ? 'Hits ' + duel.score.hits + ' · Parries ' + duel.score.parries + ' · R to reset' :
    battlefield() ? (duel.standing.length + 1) + ' standing · Q to switch' :
    survival() ? 'Round ' + (game.stage+1) + ' · Blood ' + Math.round(player.condition.blood*100) + '%' :
    campaign() ? 'Reputation ' + game.rep + ' · ' + game.coins + ' coins' : '';
}

/* ---------- camera ---------- */
let camSnap = true, menuA = 0, camFov = 40;
function cam(dt) {
  let fov = 40;
  if (game.state === 'menu') {
    menuA += dt * .06; _p.set(1.65+Math.sin(menuA)*.48,1.48,Math.max(3.8,7.6/camera.aspect-1.2)); _l.set(.42,.98,-1.2);
  } else {
    _f.subVectors(enemy.pos, player.pos).setY(0); const dist = _f.length() || 1; _f.multiplyScalar(1 / dist);
    _r.set(-_f.z, 0, _f.x);                                   // the player's right hand side
    if (game.state === 'replay') {
      // a slow walk around the dying, low and close
      const R = Replay.state(), k = (R.t - R.t0) / ((R.t1 - R.t0) || 1), v = duel.over.loser.pos, a = Math.atan2(_r.x, _r.z) + Math.PI - .5 - k * 1.5;
      _m.copy(v).lerp(duel.over.victor.pos, .4);
      _p.set(_m.x + Math.sin(a) * (4.6 - k * 1.2), .75 + k * .5, _m.z + Math.cos(a) * (4.6 - k * 1.2)); _l.copy(_m); _l.y = 1; fov = 33;
    } else if (game.state === 'end' || game.state === 'verdict') {
      // step out to the side: the whole cut, drawn in profile
      const v = duel.over.loser.pos; _m.addVectors(player.pos, enemy.pos).multiplyScalar(.5);
      const k = Math.min(1, game.endT / 5);
      _p.copy(_m).addScaledVector(_r, 5.4 - k * 1.2).addScaledVector(_f, duel.over.loser === enemy ? -.6 : .6); _p.y = 1.15 + k * .5;
      _l.copy(_m).lerp(v, .35); _l.y = .95; fov = 36;
    } else {
      // Swing out to a three-quarter view at close measure so the leading
      // fighter does not hide the point of contact.
      const close = THREE.MathUtils.smoothstep(2.9 - dist, 0, 1.65);
      _p.copy(player.pos).addScaledVector(_f, -(3.3 + dist * .3) + 2.1 * close)
        .addScaledVector(_r, 2.1 + dist * .1 + 1.26 * close);
      _p.y = 2.3 + dist * .06 - .55 * close;
      _l.copy(player.pos).addScaledVector(_f, dist * .72).addScaledVector(_r, .1); _l.y = 1.05;
    }
  }
  const k = camSnap ? 1 : 1 - Math.exp(-dt * (game.state === 'end' ? 2.4 : game.state === 'replay' ? 3 : 5)); camSnap = false;
  camPos.lerp(_p, k); camLook.lerp(_l, k);
  camera.position.copy(camPos); camera.lookAt(camLook);
  camFov += (fov - camFov) * Math.min(1, dt * 3); camera.fov = camFov - G.look.punch * 4.5; camera.updateProjectionMatrix();
}

/* ---------- frame ---------- */
const IDLE = { mx: 0, mz: 0, stance: null, attack: false, thrust: false, guard: false, dodge: false };
function pressure() {
  if (!duel || game.state !== 'fight') return .3;
  const f = duel.all, busy = f.some(x => x.state === 'windup' || x.state === 'strike' || x.state === 'bind') ? .15 : 0;
  if (f.some(x => x.state === 'broken' || x.state === 'kneel')) return 1;
  return .25 + Math.max(...f.map(x => x.posture)) / 100 * .45 + Math.max(...f.map(x => x.condition.trauma)) * .28 + busy;
}
function update(dt, forced) {
  game.time += dt; game.t += dt; sfx.tick(pressure());
  const inp = Input.read(), intent = forced || inp.intent;
  if (inp.confirm) proceed();
  if (sayT > 0 && (sayT -= dt) <= 0) $('msg').className = '';
  if (game.state === 'menu') {
    player.fig.update(dt); enemy.fig.update(dt); return;
  }
  if (game.state === 'intro') {
    duel.hold = true; duel.step(dt, IDLE); duel.time = 0; duel.hold = false;
    if (!game.bowed && game.t > .7) { game.bowed = true; for (const f of duel.all) f.fig.go(['rest', .25, 'io'], ['bow', .45, 'io'], ['bow', .3], [f.stance, .55, 'io']); }
    if (game.t > 2.6 || (game.t > .6 && (inp.intent.attack || inp.confirm))) {
      game.state = 'fight'; show('card', false); Input.state.fighting = true; sfx.bell(); sfx.music('duel');
      for (const f of [player, enemy]) { f.poseName = ''; }
    }
  } else if (game.state === 'fight') {
    const vic = duel.awaiting;
    if (inp.swap) duel.swap = true;
    if (vic && inp.finish) game.finish = 'fatal'; else if (vic && inp.bare) game.finish = 'bare'; else if (vic && intent.attack && !game.finish) game.finish = 'clean';
    else if (vic && inp.mercy && !game.finish) game.mercy = true;
    show('prompt', vic && !game.finish && !game.mercy);
    if (vic && game.finish && player.state !== 'execute') duel.execute(player, duel.kneeling[0], game.finish);
    else if (vic && game.mercy && player.state === 'idle') duel.spare(player);
    if ((dizzyT -= dt) < 0) { dizzyT = .16; for (const f of duel.all) if (f.state === 'broken') { const a = game.time * 7; G.burst('star', _p.copy(f.fig.neckW).add(_l.set(Math.cos(a) * .24, .34, Math.sin(a) * .24)), 0xe9b949, .2, .32, null, 1.2); } }
    duel.step(dt, vic ? IDLE : intent); enemy = duel.b; Replay.record(duel.time, duel.all.map(f => f.fig));
  } else if (game.state === 'replay') {
    const figs = duel.all.map(f => f.fig), R = Replay.state(), before = R.t < R.killT;
    const done = Replay.tick(dt, figs) || (game.t > .5 && (inp.intent.attack || inp.confirm));
    if (before && R.t >= R.killT) { slash(); sfx.at(duel.over.loser.pos,()=>sfx.kill()); }
    G.look.kill = 0;
    if (done) { Replay.finish(figs); show('replay', false); G.look.kill = 0; verdict(); }
  } else if (game.state === 'verdict') {
    G.look.dim = Math.min(.5, G.look.dim + dt);
  } else {
    duel.step(dt, IDLE); game.endT += dt;
    if (game.state === 'end') Replay.record(duel.time, duel.all.map(f => f.fig));
    G.look.kill = duel.over.mercy || game.state !== 'end' ? 0 : Math.max(0, 1 - game.endT / .16);       // one stark frame on the cut, then the scene as it is
    if (duel.over.draw) game.won = false;
    if (game.state === 'end' && game.endT > (duel.over.mercy ? 2.4 : 3.4)) {
      const k = duel.over.t;
      if (!practice() && !duel.over.mercy && Replay.start((duel.fatalT != null ? Math.min(duel.fatalT - 1, k - 2.5) : k - 3.2), k)) { game.state = 'replay'; game.t = 0; camSnap = true; show('replay', true); }
      else verdict();
    }

  }

}
let last = performance.now(), accumulated = 0;
const step = 1 / 60;
function frame(ts) {
  const dt = Math.min(.05, Math.max(0, (ts - last) / 1000)); last = ts;
  if (!game.paused) {
    accumulated += dt;
    while (accumulated + 1e-10 >= step) {
      update(step); G.tick(step, game.time); accumulated -= step;
    }
  }
  cam(dt);
  camera.updateMatrixWorld();
  const replay=game.state==='replay' && Replay.state();
  sfx.scene(player,camera,duel,game.state,replay && Math.abs(replay.t-replay.killT)<.34);
  if (game.portrait) game.portrait(); if (player) hud(); G.render(dt);
  requestAnimationFrame(frame);
}
// a quiet pair on the menu so the court is not empty
player = new Fighter(PLAYER, true); newEnemy(4, true);
function poseMenu() {
player.reset(2.45, -1.2, -Math.PI / 2); enemy.reset(.77, -1.2, Math.PI / 2);
player.fig.snap('left'); enemy.fig.snap('high'); player.fig.update(0); enemy.fig.update(0);
}
poseMenu(); show('menu', true);
// sound may only start on a gesture: the first touch or key brings up the wind and the menu theme
const wake = () => { if (sfx.boot() && game.state === 'menu') sfx.music('menu'); };
addEventListener('pointerdown', wake); addEventListener('keydown', wake);
requestAnimationFrame(frame);

/* test hook: drive the simulation without the render loop */
window.ZAN = { menu, selectMode, game, G, T, AI, LADDER, pop, sfx, get player() { return player; }, get enemy() { return enemy; }, get foes() { return foes; }, get duel() { return duel; }, get ai() { return ai; },
  proceed, sim(sec, intent, dt = 1 / 60) { for (let t = 0; t < sec; t += dt) { update(dt, typeof intent === 'function' ? intent() : intent); G.tick(dt, game.time); } } };
