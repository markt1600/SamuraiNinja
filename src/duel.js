/* ZAN — the rules of the duel. Three guards, cuts from the guard you hold,
   a thrust, a timed parry, feints, posture, moving blade contacts and persistent injuries. */
import * as THREE from 'three';
import { Figure, POSE } from 'zan/figure';
import * as G from 'zan/gfx';
import { sample, contact, injury, Condition } from './contact.js?v=v82';
import { sfx } from 'zan/audio';

export const MIRROR = { high: 'high', left: 'right', right: 'left' };
export const DIRS = ['high', 'left', 'right'];
export const T = {
  wind: .52, thrustWind: .42, riposteWind: .3, follow: .14,
  recover: .4, whiff: .5, thrustRecover: .62, feint: .2,
  parry: .2, regrip: .24, stagger: .9, hit: .55, broken: 1.9, clash: .42, bind: 1.25,
  dodge: .3, dodgeCd: .55, stance: .09,
  reach: 2.4, thrustReach: 2.8,
};
const cap = s => s[0].toUpperCase() + s.slice(1);
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const rnd = (a, b) => a + Math.random() * (b - a);
let ATK_ID = 1;

export class Fighter {
  constructor(def, isPlayer) {
    this.def = def; this.name = def.name; this.isPlayer = isPlayer;
    this.fig = new Figure(def.look); this.pos = this.fig.pos;
    this.fig.onStep = sp => sfx.step(sp,this.pos);
    this.fig.onDrop = sfx.drop; this.fig.onFall = sfx.fall;
    this.reset(0, 0, 0);
  }
  reset(x, z, yaw) {
    this.glide = new THREE.Vector3(); this.balance = 1; this.slipTime = 0;
    this.condition = new Condition(); this.frame = null; this.lastWound = null;
    this.yaw = yaw; this.fig.place(x, z, yaw); this.fig.snap('rest');
    this.state = 'idle'; this.t = 0; this.dur = 0; this.stance = 'high'; this.stanceT = 1; this.poseName = '';
    this.posture = 0; this.lastPosture = -9; this.guard = false; this.guardAt = -9; this.guardUp = -9; this.guardHeld = false;
    this.atk = null; this.atkId = 0; this.atkW = 0; this.dodgeCd = 0; this.buffer = null; this.riposteUntil = 0;
    this.vel = new THREE.Vector3(); this.push = new THREE.Vector3(); this.alive = true; this.dripT = 0; this.dodgeSide = false;
    this.chops = []; this.drive = 0; this.spared = false; this.walk = new THREE.Vector3();
  }
  get wounds() { return this.condition.wounds.length; }
  get busy() { return this.state !== 'idle'; }
  get helpless() { return this.state === 'broken' || this.state === 'kneel'; }
  set(state, dur = 0) { this.state = state; this.t = 0; this.dur = dur; this.fig.striking = false; }
  fwd(out) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  left(out) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  addPosture(n, duel) {
    this.posture = Math.min(100, this.posture + n); this.lastPosture = duel.time;
    if (this.posture >= 100 && this.state !== 'broken' && this.alive && this.state !== 'kneel') {
      this.set('broken', T.broken); this.atk = null; this.fig.go(['reel', .16], ['broken', .4, 'io']);
      sfx.at(this.pos,()=>sfx.breakPosture()); G.burst('ring', this.fig.chest, G.BLOOD, 1, .42, null, 3.6); G.look.impact = .7; G.look.punch = .5; duel.emit('broken', this); return true;
    }
    return false;
  }

  startAttack(thrust, duel, low = false) {
    const rip = duel.time < this.riposteUntil;
    const style = this.def.style;
    const tempo = style==='power' ? 1.12 : style==='point' && thrust ? .88 :
      style==='counter' && rip ? .83 : style==='deceptive' && !thrust ? 1.06 : 1;
    const W = tempo * (rip ? T.riposteWind : thrust ? T.thrustWind : T.wind) * (1 + .24 * (this.fig.bladeLen - 1) + .2 * (1-this.balance)) / Math.sqrt(this.condition.grip);
    const dir = low && this.stance === 'high' ? 'left' : this.stance;
    this.atk = { dir, thrust, rip, low, target: this.target }; this.atkId = ATK_ID++; this.atkW = W; this.set('windup', W);
    this.riposteUntil = 0; this.buffer = null;
    const path = low ? (dir === 'left' ? 'low' : 'lowRight') : dir;
    this.fig.attack(dir, path, W, thrust);
    sfx.at(this.pos,()=>sfx.windup(thrust));
  }

  update(dt, I, foe, duel) {
    this.t += dt; this.stanceT += dt; this.dodgeCd -= dt;
    const fig = this.fig, time = duel.time;
    _v.subVectors(foe.pos, this.pos).setY(0); const dist = _v.length();
    if (this.alive && !['kneel','dodge','lodged'].includes(this.state)) {
      let d = Math.atan2(_v.x, _v.z) - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      const winding = this.state === 'windup';
      const committed = this.state === 'strike' || (winding && this.t > this.dur * .55);
      const turn = THREE.MathUtils.clamp(d, -1, 1) * Math.min(1, dt * (committed ? .65 : winding ? 5 : 12)) * this.balance;
      this.yaw += turn;
      this.balance = Math.max(.48, this.balance - Math.abs(turn)*.11);
    }
    // guard edges: a parry is a fresh press, not a held or mashed button
    const gEdge = I.guard && !this.guardHeld;
    if (gEdge && time - this.guardUp > T.regrip) this.guardAt = time;
    if (!I.guard && this.guardHeld) this.guardUp = time;
    this.guardHeld = I.guard; this.guard = I.guard && this.state === 'idle';
    this.vel.set(0, 0, 0);

    switch (this.state) {
      case 'idle': {
        if (I.stance && I.stance !== this.stance) { this.stance = I.stance; this.stanceT = 0; sfx.at(this.pos,()=>sfx.stance()); }
        const want = this.guard ? 'b' + cap(this.stance) : this.stance;
        if (want !== this.poseName) { this.poseName = want; fig.go([want, this.guard ? .09 : .16, 'out']); }
        const sp = this.guard ? 1.3 : 1;
        this.fwd(_v).multiplyScalar(I.mz * (I.mz > 0 ? 2.7 : 2.2) * sp); this.left(_w).multiplyScalar(I.mx * 2.3 * sp);
        _v.add(_w); if (this.guard) _v.multiplyScalar(.55);
        _v.clampLength(0, this.guard ? 1.93 : 2.7);
        this.walk.add(_v.sub(this.walk).clampLength(0, 8.5 * dt)); this.vel.add(this.walk);                // a body has weight: it takes a moment to start and to stop
        const b = this.buffer; this.buffer = null;
        if (I.dodge && this.dodgeCd <= 0) {
          let mx = I.mx, mz = Math.min(0, I.mz); if (!mx && !mz) mz = -1;
          const l = Math.hypot(mx, mz); this.dodgeSide = Math.abs(mx) > .5;
          this.fwd(_v).multiplyScalar(mz / l); this.left(_w).multiplyScalar(mx / l);
          this.dodgeDir = _v.add(_w).clone(); this.set('dodge', T.dodge); this.dodgeCd = T.dodgeCd + T.dodge; this.poseName = '';
          fig.go(['dodge', .1, 'out'], [this.stance, .22, 'io']); sfx.at(this.pos,()=>sfx.dash()); G.puff(this.pos, 6); G.burst('streak', fig.chest, 0x15120f, 2.6, .22, this.dodgeDir, 1.3);
        } else if (I.attack || b === 'cut') this.startAttack(false, duel, I.mz < -.35 || I.low);
        else if (I.thrust || b === 'thrust') this.startAttack(true, duel);
        break;
      }
      case 'windup': {
        if (I.thrust && !this.atk.resolved && !this.atk.thrust && !this.atk.rip && !this.atk.exec && this.t < .3) { this.startAttack(true, duel); break; }   // a second click turns the cut into a thrust
        const phase = Math.min(1, this.t / this.dur);
        const step = Math.max(0, (phase - .22) / .78);
        const reach = (this.atk.thrust ? .64 : .45) * this.fig.root.scale.x + .78 * this.fig.bladeLen;
        const gap = Math.max(0, dist - reach);
        const speed = (this.atk.thrust ? 4.6 : 3.8) * Math.sin(Math.PI * step);
        this.fwd(this.vel).multiplyScalar(Math.min(speed, gap * 17));
        fig.striking = this.t > this.dur * .58;
        if (!this.atk.glint && this.dur - this.t < T.parry) { this.atk.glint = true; G.burst('star', fig.tip, 0xffffff, .19, .095); }
        if (gEdge && this.t < this.dur * (this.def.style==="deceptive" ? .69 : .6) && !this.atk.rip && !this.atk.resolved) {           // feint
          this.atk = null; this.set('recover', T.feint); this.poseName = ''; fig.go([this.stance, T.feint, 'out']); duel.emit('feint', this);
        } else if (this.t >= this.dur) { G.spray(fig.feet[1].p, this.fwd(_w), 5, .9); this.set('strike', T.follow); fig.striking = true; }
        break;
      }
      case 'strike':
        fig.striking = true;
        if (this.t >= this.dur) {
          if (!this.atk.resolved) {
            if (!this.atk.sounded) sfx.at(this.pos,()=>sfx.whoosh()); this.recoverDur = this.atk.thrust ? T.thrustRecover + .08 : T.whiff;
            this.balance = Math.max(.48,this.balance-(this.def.style==='power' ? .31 : .16));
            const dodged = this.atk.target.state === 'dodge';
            duel.emit(dodged ? 'evade' : 'whiff', dodged ? this.atk.target : this);
          }
          const d = (this.recoverDur || T.recover) / this.condition.grip; this.set('recover', d); this.poseName = ''; fig.go([this.stance, d * .95, 'settle']); }
        break;
      case 'lodged':
        if (this.t > (I.mz < -.3 ? .13 : this.dur) || dist > 2.3) {
          sfx.pull(fig.tip); this.fwd(this.push).multiplyScalar(-1.3);
          fig.go([this.stance,.28,'out']); this.set('recover', .31); this.poseName = '';
        }
        break;
      case 'recover':
        if (I.attack) this.buffer = 'cut'; else if (I.thrust) this.buffer = 'thrust';
        if (this.t >= this.dur) { this.set('idle'); this.atk = null; this.recoverDur = 0; }
        break;
      case 'dodge':
        this.vel.copy(this.dodgeDir).multiplyScalar(5.6 * (1 - this.t / this.dur * .6));
        if (this.t >= this.dur) this.set('recover', .1);
        break;
      case 'stagger': case 'hit': case 'clash':
        if (this.t >= this.dur) { this.set('idle'); this.poseName = ''; }
        break;
      case 'broken':
        if (this.t >= this.dur) { this.posture = 45; this.set('idle'); this.poseName = ''; duel.emit('recovered', this); }
        break;
      case 'bind':
        if (I.mz > .3) this.drive += dt * this.condition.grip * this.condition.mobility;
        if (I.dodge) { this.fwd(this.dodgeDir = new THREE.Vector3()).multiplyScalar(-1); this.dodgeSide = false; this.set('dodge', T.dodge); this.dodgeCd = T.dodgeCd; this.poseName = ''; fig.go(['dodge', .1, 'out'], [this.stance, .22, 'io']); sfx.at(this.pos,()=>sfx.dash()); }
        break;
      case 'execute': {
        const A = this.atk;
        if (!A) {
          while (this.chops.length && this.chops[0] !== 'head' && foe.fig.armOff[this.chops[0] === 'armR' ? 1 : 0]) this.chops.shift();
          if (!foe.alive || !this.chops.length) { this.endExec(duel); break; }
          if (dist > (this.bare ? 1.22 : 1.5)) this.fwd(this.vel).multiplyScalar(1.5);
          else {
            const part = this.chops.shift(), d = part === 'head' ? 'left' : 'high';
            this.atk = { dir: d, thrust: false, exec: true, part }; this.t = 0;
            if (this.bare) { const h = part === 'head' ? 'H' : ''; fig.sword.visible = false; fig.go(['grab' + h, .5, 'io'], ['grab' + h, .22], ['rip' + h, .1, 'in'], ['rip' + h, .35]); }
            else { fig.go([d + 'C', .5, 'io'], [d + 'C', .2], [d + 'M', .07, 'in'], [d + 'E', .08, 'lin']); sfx.at(this.pos,()=>sfx.windup(false)); }
          }
        } else {
          fig.striking = !this.bare && this.t > .7 && this.t < .98;
          if (this.t >= .8 && !A.done) { A.done = true; duel.chop(this, foe, A.part); }
          if (this.t >= 1.35) { if (this.chops.length && foe.alive) { this.atk = null; this.t = 0; } else this.endExec(duel); }
        }
        break;
      }
    }
    // shoves and knock-back bleed off quickly
    if (this.push.lengthSq() > 4 && Math.random() < dt * 30) G.spray(this.pos, _w.copy(this.push).normalize().negate(), 2, .8);       // heels ploughing the snow
    const traction = G.traction(this.pos) ?? 1;
    this.balance = Math.min(1, this.balance + dt * (this.state==='idle' ? .66 : .12) * traction);
    this.vel.multiplyScalar(this.condition.mobility * this.balance);
    if (traction < .8 && this.alive && this.state !== 'kneel') {
      if (this.glide.distanceTo(this.vel) > 3 && time > this.slipTime) {
        this.slipTime = time+1; this.balance = .6; duel.emit('slip',this);
      }
      this.vel.copy(this.glide.lerp(this.vel, 1-Math.exp(-dt*9*traction)));
    } else this.glide.copy(this.vel);
    if (this.alive && this.state === 'idle' && this.condition.shock > .5 && time > this.slipTime) {
      this.slipTime = time + 2.5;
      this.left(this.push).multiplyScalar(this.condition.leftLeg > this.condition.rightLeg ? 1.45 : -1.45);
      this.balance = .52; fig.go(['reel',.12], [this.stance,.23]); this.set('stagger',.35);
    }
    fig.shock = this.condition.shock;
    this.vel.add(this.push); this.push.multiplyScalar(Math.exp(-7 * dt));
    this.pos.addScaledVector(this.vel, dt);
    // composure returns when the pressure is off
    if (this.alive && this.state !== 'broken' && time - this.lastPosture > 1.5 && !this.guard)
      this.posture = Math.max(0, this.posture - 11 * this.condition.strength * this.condition.grip * Math.max(.35, 1 - this.condition.chest * .55) * dt);
    if (this.alive && this.condition.external > 1 && (this.dripT -= dt) < 0) {
      this.dripT = rnd(.35, .65) / Math.min(3, this.condition.external / 10);
      const source = this.condition.wounds.reduce((a, b) => a.external > b.external ? a : b);
      const point = source.point || this.frame?.zones[source.zone]?.center || fig.chest;
      sfx.drip(point,source.artery);
      if (source.artery) {
        this.dripT = .55 + .15*this.condition.shock;
        G.gush({at:point,dir:this.fwd(new THREE.Vector3()).setY(.23),dur:.15,speed:3.6*this.condition.blood**3,strands:2,width:.019,spread:.21});
      } else G.bleed(point, _v.set(0, -1, 0), 1, .6, .3);
    }
    if (this.state !== 'idle') this.walk.multiplyScalar(Math.max(0, 1 - 10 * dt));
    fig.exert = this.alive ? Math.min(1, this.posture / 100 + this.condition.trauma * .4) : 0;
    fig.hunch = Math.min(1, this.condition.abdomen + .5 * this.condition.chest);
    fig.gripLoss = 1 - this.condition.grip;
    fig.leftLeg = this.condition.leftLeg; fig.rightLeg = this.condition.rightLeg;
    fig.yaw = this.yaw; fig.vel.copy(this.vel);
  }
  endExec(duel) { this.fig.sword.visible = true; if (duel.over) this.flourish(); else { this.atk = null; this.set('idle'); this.poseName = ''; } }
  flourish() {
    this.atk = null; this.set('done'); this.fig.go(['flick', .22, 'out'], ['flick', .5], ['sheath', .8, 'io'], ['sheath', .5], ['sheath', 9]); sfx.at(this.pos,()=>sfx.flick());
    // chiburi: the blood is thrown off the blade in one line across the snow
    setTimeout(() => { const f = this.fig; if (f.bloody && f.root.parent) { G.bleed(f.tip, this.left(new THREE.Vector3()).multiplyScalar(-1).setY(-.15), 26, 5, .18); f.setBloody(false); } }, 230);
  }
}

const STILL = { mx: 0, mz: 0, stance: null, attack: false, thrust: false, guard: false, dodge: false };
export class Duel {
  /** One AI per opponent. Battlefield fighters can target one another. */
  constructor(a, foes, ais, emit, options = {}) {
    this.mode = options.mode || 'Ladder'; this.drill = options.drill;
    this.history = options.history || {}; this.rep = options.reputation || 0;
    this.field = this.mode === 'Battlefield'; this.score = {hits:0,parries:0};
    this.pending = [];
    this.a = a; this.foes = foes; this.ais = ais; this.emit = emit || (() => {});
    this.all = [a, ...foes]; foes.forEach(f => { f.target = a; }); a.target = foes[0];
    ais.forEach((x, i) => { x.flank = foes.length > 1 ? (i ? -1 : 1) : 0; });
    this.time = 0; this.hitStop = 0; this.slow = 0; this.over = null; this.fountains = []; this.yieldT = 0; this.bind = null; this.swap = false;
  }
  get b() { return this.a.target; }
  get standing() { return this.foes.filter(f => f.alive && !f.spared && f.state !== 'kneel'); }
  get kneeling() { return this.foes.filter(f => f.alive && !f.spared && f.state === 'kneel'); }
  /** every opponent still breathing is on their knees: the victor chooses */
  get awaiting() { return !this.over && this.a.alive && this.a.state !== 'kneel' && !this.standing.length && this.kneeling.length > 0; }
  retarget() {
    const a = this.a; if (a.state === 'execute' || a.state === 'bind') return;
    let pool = this.standing; if (!pool.length) pool = this.kneeling; if (!pool.length) return;
    const d = f => Math.hypot(f.pos.x - a.pos.x, f.pos.z - a.pos.z);
    if (this.swap && pool.length > 1) { this.lockUntil=this.time+1.25; a.target = pool[(pool.indexOf(a.target)+1)%pool.length]; this.emit('target', a.target); }
    else if (!pool.includes(a.target)) { a.target = pool.reduce((m, f) => d(f) < d(m) ? f : m); this.emit('target', a.target); }
    else if (pool.length > 1 && a.state === 'idle' && !(this.time<this.lockUntil)) { const o = pool.reduce((m,f)=>d(f)<d(m)?f:m); if (d(o) < d(a.target) - .9) { a.target = o; this.emit('target', o); } }
    this.swap = false;
  }
  step(dt, intent) {
    if (this.hitStop > 0) { this.hitStop -= dt; return; }
    if (this.slow > 0) { this.slow -= dt; dt *= .22; }
    this.time += dt;
    const { a, foes, all } = this;
    if (!this.over) this.retarget();
    for (const event of this.pending) if (this.time >= event.at) event.run();
    this.pending = this.pending.filter(e=>e.at>this.time);
    if (this.over && !this.over.draw && !this.over.mercy && this.time-this.over.t < 3.5) {
      const v = this.over.victor;
      v.condition.tick(dt);
      if (v.condition.incapacitated) {
        this.over.draw = true; v.alive = false; v.set('dead'); v.atk = null;
        v.fig.dropSword(); v.fig.go(['kneel',.33],['deadF',.75]); v.fig.fallen = true;
      }
    }
    const ints = foes.map((f,i) => {
      if (this.hold || this.over || !f.alive) return STILL;
      if (this.field && (!f.busy || !f.target.alive)) {
        const nearby = all.filter(o=>o!==f && o.alive && o.state!=='kneel');
        nearby.sort((x,y)=>x.pos.distanceToSquared(f.pos)-y.pos.distanceToSquared(f.pos));
        if (nearby.length && (!nearby.includes(f.target) || nearby[0].pos.distanceTo(f.pos)+.28 < f.target.pos.distanceTo(f.pos))) {
          f.target = nearby[0]; this.ais[i].queue = this.ais[i].plan = null;
        }
      }
      if (this.mode === 'Dojo' && this.drill !== 'spar') {
        if (this.drill === 'guard') return {...STILL,guard:true,stance:MIRROR[a.stance]};
        if (this.drill === 'counter') return {...STILL,stance:'high',mz:f.pos.distanceTo(a.pos)>2.1?1:0,attack:this.time%2.3<dt};
        return STILL;
      }
      return this.ais[i].think(dt,f,f.target,this);
    });
    a.update(dt, intent, a.target, this); foes.forEach((f, i) => f.update(dt, ints[i], f.target, this));
    this.tickBind(dt);
    // bodies do not pass through each other, and the ring holds them
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const p = all[i], q = all[j]; if (!p.alive || !q.alive) continue;
      _v.subVectors(q.pos, p.pos).setY(0); let d = _v.length();
      if (d < 1.12) {
        if (d < 1e-3) _v.set(0, 0, 1); else _v.divideScalar(d);
        const massP = p.fig.root.scale.x ** 2 * p.fig.root.scale.y;
        const massQ = q.fig.root.scale.x ** 2 * q.fig.root.scale.y;
        const share = massP / (massP + massQ);
        q.pos.addScaledVector(_v, (1.12 - d) * share);
        p.pos.addScaledVector(_v, -(1.12 - d) * (1 - share));
      }
    }
    for (const f of all) { const r = Math.hypot(f.pos.x, f.pos.z); if (r > G.RING - .4) f.pos.multiplyScalar((G.RING - .4) / r); f.fig.update(dt); }
    if (!this.over) {
      for (const f of all) { f.previous = f.frame; f.frame = sample(f.fig); }
      if (!this.hold && !this.awaiting && a.state !== 'kneel') {
        const strikes = [];
        for (const f of all) {
          if (!f.alive || !f.fig.striking || !f.atk || f.atk.exec || f.atk.resolved) continue;
          if(f.previous && !f.atk.sounded) {
            const velocity=_v.subVectors(f.frame.tip,f.previous.tip);
            const speed=velocity.length()/dt;
            if(speed>(f.atk.thrust?2.8:7)) {
              const alignment=f.frame.edge?Math.abs(velocity.normalize().dot(f.frame.edge)):1;
              sfx.swing(f.frame.tip,speed,alignment,f.atk.thrust); f.atk.sounded=true;
            }
          }
          const cut=G.cutScenery(f.previous,f.frame);
          if(cut) sfx.wood(cut.pos,cut.bamboo);
          for (const target of this.field ? all : f === a ? foes : [a]) {
            if (target === f) continue;
            if (!target.alive || target.spared || target.state === 'kneel') continue;
            const steel = (this.mode === 'Realism' && !target.fig.swordGone) || (target.guard && target.state === 'idle') ||
              (!this.bind && target.fig.striking && target.atk && !target.atk.resolved && !target.atk.exec);
            const hit = contact(f.previous, f.frame, target.previous, target.frame, dt, f.atk, f.yaw, steel);
            if (hit) strikes.push({ f, target, hit, attack: f.atk });
          }
        }
        for (const { f, target, hit, attack } of strikes.sort((a, b) => a.hit.t - b.hit.t)) {
          if (!this.over && f.alive && f.atk === attack && !attack.resolved && target.alive && target.state !== 'kneel') this.resolve(f, target, hit);
        }
        for (const f of all) {
          if (this.over || this.awaiting || a.state === 'kneel') break;
          if (!f.alive || f.state === 'kneel' || f.spared) continue;
          f.condition.tick(dt, f.fig.striking ? 1 : f.vel.length() / 3);
          if (f.condition.incapacitated) this.collapse(f);
        }
      }
    }
    // the player on their knees: the opponent does not hesitate, and takes everything
    if (a.state === 'kneel' && !this.over) {
      this.yieldT += dt;
      const ex = foes.find(f => f.alive && f.state === 'idle' && !f.spared);
      if (this.yieldT > 1.3 && ex && !foes.some(f => f.state === 'execute')) this.execute(ex, a, 'clean');
    }
  }
  fountain(fig, at, span, k = 1, dx = 0, dz = 0) { this.fountains.push({ fig, at, until: this.time + span, span, k, dx, dz }); }
  /** mode: 'clean' (one stroke), 'fatal' (both arms, then the head) or 'bare' (the same, by hand) */
  execute(vic, target, mode) {
    if (vic.state !== 'idle' && vic.state !== 'recover') return;
    if (mode !== 'clean' && this.fatalT == null) this.fatalT = this.time;
    vic.bare = mode === 'bare'; vic.target = target; vic.chops = mode === 'clean' ? ['head'] : ['armR', 'armL', 'head']; vic.set('execute'); vic.atk = null; vic.poseName = '';
  }
  spare(vic) {
    if (this.over) return; const k = this.kneeling; if (!k.length) return;
    k.forEach(f => { f.spared = true; }); vic.flourish();
    this.over = { victor: vic, loser: k[0], mercy: this.foes.every(f => f.spared), t: this.time }; this.emit('over', this.over);
  }
  /** one blow of an execution */
  chop(att, def, part) {
    if (att.bare) sfx.thud();
    if (part === 'head') return this.kill(att, def, 'left', true);
    const side = part === 'armR' ? 1 : 0, out = def.left(new THREE.Vector3()).multiplyScalar(side ? -1 : 1);
    if (!def.fig.sever(side, out)) return;
    G.gush({ at: def.fig.shW[side], dir: out.clone().setY(.55), dur: 2.4, speed: 3.6, pulse: 1.8, strands: 2, spread: .16, width: .04, pool: true });
    G.gush({ at: def.fig.shW[side], dir: out.clone().setY(.2), dur: .2, speed: 5.5, strands: 3, spread: .5, width: .035 });
    G.bleed(def.fig.shW[side], out.setY(.5), 10, 5, .5); G.look.shake = .6; this.hitStop = .09;
    G.burst('streak', def.fig.shW[side], G.BLOOD, 3.4, .3, _w.set(0, -1, 0), 1.4); G.burst('streak', def.fig.shW[side], 0xffffff, 2.6, .16, _w, 1.5);
    sfx.at(def.pos,()=>sfx.cut()); sfx.voice(def,1); def.fig.go(['hurt', .12, 'out'], ['kneel', .4, 'io']); this.emit('sever', def);
  }

  tickBind(dt) {
    const B = this.bind; if (!B) return;
    const { x, y } = B; B.t += dt;
    if (x.state !== 'bind' || y.state !== 'bind') {                      // someone slipped out, or was cut out of it
      for (const f of [x, y]) if (f.state === 'bind') { f.set('idle'); f.poseName = ''; }
      this.bind = null; return;
    }
    if (Math.random() < dt * 14) G.sparks(_v.copy(x.fig.tip).lerp(y.fig.tip, .5), 2);
    const diff = x.drive - y.drive;
    if (Math.abs(diff) > .32) { this.bind = null; this.clinch(diff > 0 ? x : y, diff > 0 ? y : x); }
    else if (B.t > T.bind) {
      this.bind = null; const away = _v.subVectors(y.pos, x.pos).setY(0).normalize();
      x.push.addScaledVector(away, -3); y.push.addScaledVector(away, 3);
      for (const f of [x, y]) { f.set('clash', .3); f.poseName = ''; f.fig.go([f.stance, .28, 'io']); f.addPosture(8, this); }
      this.emit('unbind');
    }
  }
  /** whoever drove harder through the bind takes the clinch */
  clinch(w, l) {
    const away = _v.subVectors(l.pos, w.pos).setY(0).normalize().clone();
    let kind, post, shove, stun;
    if (l.posture >= 62) { kind = 'throw'; post = 100; shove = 3.5; stun = .7; }
    else if (l.wounds > 0) { kind = 'pommel'; post = 30; shove = 3; stun = .85; }
    else if (Math.random() < .5) { kind = 'kick'; post = 28; shove = 6; stun = .65; }
    else { kind = 'shove'; post = 20; shove = 7.5; stun = .55; }
    const pose = kind === 'throw' ? 'shove' : kind;
    w.set('recover', .42); w.poseName = ''; w.atk = null; w.fig.go([pose, .1, 'out'], [pose, .12], [w.stance, .2, 'io']);
    l.push.addScaledVector(away, shove); l.atk = null; G.look.shake = .55; this.hitStop = .07; G.burst('ring', l.fig.chest, 0x15120f, .8, .28, null, 3); G.inkSplash(l.fig.chest, away, 10); sfx.at(l.pos,()=>sfx.thud()); sfx.voice(l,.48); G.puff(l.pos, 8);
    if (!l.addPosture(post, this)) { l.set('stagger', stun); l.poseName = ''; l.fig.go(['reel', .12, 'out'], ['reel', stun - .4], [l.stance, .28, 'io']); }
    this.emit('clinch', w, kind);
  }

  collapse(f) {
    if (this.field || this.mode === 'Realism' && (f.condition.blood < .65 || f.condition.head >= 1)) {
      const other = f.lastAttacker?.alive ? f.lastAttacker : this.all.find(o=>o!==f && o.alive);
      this.kill(other,f,'collapse',false,{point:f.fig.chest,direction:f.fwd(new THREE.Vector3()).negate()});
    } else this.yieldFighter(f);
  }

  yieldFighter(def) {
    def.atk = null; def.guard = false; def.set('kneel');
    def.fig.go(['hurt', .2, 'out'], ['kneel', .6, 'io']);
    def.fig.dropSword(); this.yieldT = 0; this.emit('yield', def);
  }

  resolve(att, def, hit) {
    const atk = att.atk;
    atk.resolved = true;
    att.recoverDur = atk.thrust ? T.thrustRecover : T.recover;
    const mid = hit.point;
    const away = _v.subVectors(def.pos, att.pos).setY(0).normalize().clone();
    // both blades arriving together: they lock
    const leverage = (att.def.style==='power'?1.22:1) * (.4 + (hit.guardU ?? .55)) / (.4 + (hit.u ?? .55));
    if (hit.part === 'steel' && hit.slide < .89 && def.fig.striking && def.atk && !def.atk.resolved && !this.bind) {
      for (const f of [att, def]) { f.atk = null; f.drive = 0; f.set('bind'); f.poseName = ''; f.fig.go(['bind', .1, 'out']); }
      G.sparks(mid, 26); sfx.at(mid,()=>{sfx.clang(1.25);sfx.scrape();}); G.look.shake = .5; this.hitStop = .08;
      G.burst('star', mid, 0xfff3c4, 1.1, .16); G.burst('ring', mid, 0x15120f, .9, .3, null, 3);
      att.addPosture(10, this); def.addPosture(10, this);
      if (att.state === 'bind' && def.state === 'bind') { att.drive = THREE.MathUtils.clamp((leverage-1)*.23,-.22,.22); this.bind = { x: att, y: def, t: 0 }; this.emit('bind'); }
      return;
    }
    const covered = def.state === 'idle' && def.guard && (hit.part === 'steel' || this.mode !== 'Realism' && (atk.thrust || (def.stance === MIRROR[atk.dir] && def.stanceT > T.stance)));
    if (covered && this.time - def.guardAt <= T.parry * def.condition.grip / (1 + def.condition.head)) {                  // parry
      const pn = 'p' + cap(def.stance);
      def.fig.go([pn, .05, 'out'], [pn, .12], ['b' + cap(def.stance), .15, 'io']); def.poseName = 'b' + cap(def.stance);
      def.riposteUntil = this.time + .7;
      G.sparks(mid, 34); sfx.at(mid,()=>sfx.parry()); G.look.shake = .45; G.look.flash = .22; this.hitStop = .1; G.look.impact = .5; G.look.punch = .45; G.look.invert = .05;
      G.burst('star', mid, 0xffffff, 1.2, .18); G.burst('ring', mid, 0x15120f, 1, .34, null, 3.6); G.burst('streak', mid, 0xffe9a8, 2.4, .16, away);
      att.atk = null; att.push.addScaledVector(away, -2.4);
      if (!att.addPosture(40, this)) { att.set('stagger', T.stagger); att.poseName = ''; att.fig.go(['reel', .14, 'out'], ['reel', .4], [att.stance, .36, 'io']); }
      if (def.isPlayer) this.score.parries++; this.emit('parry', def); return;
    }
    if (covered || hit.part === 'steel') {                                                        // block
      G.sparks(mid, 12); sfx.at(mid,()=>sfx.clang(atk.thrust ? .85 : 1,hit)); G.look.shake = .25; this.hitStop = .04;
      G.burst('star', mid, 0xfff3c4, .7, .12); G.inkSplash(mid, away, 6);
      const impulse = Math.min(1.9, hit.speed * .085 * leverage);
      if (hit.normal) {
        const slide = hit.direction.clone().addScaledVector(hit.normal,-hit.direction.dot(hit.normal)).normalize();
        att.push.addScaledVector(slide,hit.slide*.85).setY(0);
      }
      def.push.addScaledVector(away, impulse / def.fig.root.scale.x);
      att.push.addScaledVector(away, -impulse / att.fig.root.scale.x);
      att.set('recover', T.recover / att.condition.grip);
      att.poseName = '';
      // Rebound at the contact point before returning to guard.
      const back = (hit.normal ? hit.direction.clone().lerp(hit.normal.clone().negate(),.68) : hit.direction.clone()).applyAxisAngle(new THREE.Vector3(0, 1, 0), -att.yaw);
      const pose = att.fig.pose;
      const recoil = { ...pose, h: pose.h.clone().addScaledVector(back, -impulse * .052),
        d: pose.d.clone().addScaledVector(back, -impulse * (.12 + .17 * hit.u)).normalize() };
      if (hit.slide>.56 && hit.normal) {
        const tangent = hit.direction.clone().addScaledVector(hit.normal,-hit.direction.dot(hit.normal)).normalize();
        tangent.applyAxisAngle(new THREE.Vector3(0,1,0),-att.yaw);
        const skim = {...pose,h:pose.h.clone().addScaledVector(tangent,.074),d:pose.d.clone().addScaledVector(tangent,.18).normalize()};
        att.fig.go([skim,.055,'out'],[recoil,.095,'io'],[att.stance,att.dur-.15,'io']);
      } else att.fig.go([recoil, .085, 'out'], [att.stance, att.dur - .085, 'io']);
      if (!covered) { def.addPosture(impulse*8,this); this.emit('block',def); return; }
      const pn = 'b' + cap(def.stance), bp = POSE[pn];                     // a jolt through the guard, not a reel
      const jolt = { ...bp, h: bp.h.clone().add(_v.set(0, -.05, -.14)), d: bp.d.clone(), lean: bp.lean - .12 };
      def.fig.go([jolt, .05, 'out'], [pn, .22, 'io']); def.poseName = pn; def.addPosture((atk.thrust ? 28 : 19) * leverage * Math.min(1.5, hit.speed / (atk.thrust ? 5 : 11)) / def.condition.grip, this);
      this.emit('block', def); return;
    }
    if (this.mode === 'Dojo') {
      if (att.isPlayer) this.score.hits++;
      def.fig.go(['hurt',.08], [def.stance,.2]); def.atk = null; def.set('hit',.28); def.poseName = '';
      G.burst('ring', mid, 0xfff4cc, .62,.16); sfx.thud(); return;
    }
    const wound = injury(hit, atk.thrust, att.fig.bladeLen, def.def.look.kote,
      (.75+.25*att.balance) * (att.def.style==='power' ? 1.18 : 1) * (this.mode==='Realism' ? 1.45 : 1));
    const s = wound.severity;
    sfx.strike(hit,wound,def.def.look.kote && hit.part.endsWith('forearm'));
    if (s < .025) { sfx.thud(); def.addPosture(3, this); return; }
    def.lastAttacker = att; def.lastWound = wound; def.condition.add(wound); att.fig.setBloody(true, Math.min(1,(att.fig.bloodLoad||0)+.26+s*.72));
    // The edge loses speed as it passes through the target.
    if (att.fig.keys[0]?.arc) att.fig.drag = s * .56;
    const sweep = hit.direction;
    wound.point = def.fig.markWound(hit, wound);
    G.bleed(mid, sweep, Math.ceil(3 + s * (this.mode==='Cinematic'?54:26)), 1.2 + s * 4.6, .55);
    if (s > .25) G.gush({ at: wound.point, dir: sweep, dur: .09 + s * .24,
      speed: 2 + s * 4, strands: Math.ceil(4 * s), spread: .48, width: .012 + s * .024 });
    if (wound.external > 18) G.gush({ at: wound.point, dir: away.clone().negate().setY(.12),
      dur: .55 + s * 1.1, speed: 2.6, strands: 2, pulse: 1.8, width: .024, pool: true });
    G.burst('streak', mid, G.BLOOD, 1 + s * 2, .2, sweep, .8);
    G.look.impact = s * .6; G.look.punch = s * .5; G.look.shake = s * .5;
    this.hitStop = (.018 + s * .055) * (this.mode==='Cinematic'?1.8:1);
    sfx.voice(def,s);
    const impulse = hit.speed * (atk.thrust ? 1.25 : .72) / 72;
    def.push.addScaledVector(sweep, impulse / def.fig.root.scale.x).setY(0);
    att.push.addScaledVector(sweep, -impulse / att.fig.root.scale.x).setY(0);
    def.posture = Math.min(99, def.posture + s * 24); def.lastPosture = this.time;
    def.fig.impact(hit,s);
    if (this.mode==='Cinematic' && s>.55) this.slow = .46;
    if (wound.sever) this.chop(att,def,hit.part.startsWith('right')?'armR':'armL');
    if (!atk.thrust && hit.part==='neck' && wound.energy>79 && hit.alignment>.89) {
      this.kill(att,def,atk.dir==='right'?'right':'left',false); return;
    }
    if (s >= .96 && (hit.part === 'head' || hit.part === 'neck' || (hit.part === 'chest' && atk.thrust))) {
      this.kill(att, def, 'trauma', false, hit); return;
    }
    if (def.condition.incapacitated) { this.collapse(def); return; }
    if (s>.62 && (wound.fracture || atk.thrust && /abdomen|chest/.test(hit.part))) {
      att.set('lodged', .53); att.fig.go([att.fig.pose,.54]); this.emit('trapped',att);
    }
    if (s > .18 && def.state !== 'broken') {
      def.atk = null; def.guard = false; def.poseName = '';
      const duration = .18 + s * .43;
      def.set('hit', duration);
      const side = hit.part.startsWith('left') ? 1 : -1;
      const base = POSE[hit.part === 'head' || hit.part === 'neck' ? 'hurtH' :
        hit.part.includes(' ') ? (side > 0 ? 'hurtL' : 'hurtR') : 'hurt'];
      const reaction = { ...base, h: base.h.clone(), d: base.d.clone() };
      if (/thigh|shin/.test(hit.part)) {
        reaction.hy -= .13 * s; reaction.roll = side * .28 * s;
        reaction.h.x -= side * .13; reaction.twist *= .35;
      } else if (hit.part.endsWith('arm')) {
        reaction.h.y -= .24 * s; reaction.d.y -= .5 * s; reaction.d.normalize();
      } else if (hit.part === 'abdomen') reaction.lean += .28 * s;
      else if (hit.part === 'chest') reaction.lean = -.22 * s;
      def.fig.go([reaction, .1, 'out'], [def.stance, duration - .1, 'io']);
    }
    this.emit('wound', def);
  }
  sweep(att, atk, out) {
    if (atk.thrust) return att.fwd(out).setY(.25);
    if (atk.dir === 'high') return att.fwd(out).multiplyScalar(.5).setY(.9);
    return att.left(out).multiplyScalar(atk.dir === 'left' ? -1 : 1).setY(.45);
  }
  kill(att, def, how, exec, hit) {
    if (!def.alive) return;
    def.alive = false; def.set('dead'); def.atk = null; def.guard = false;
    const sw = this.sweep(att, { dir: how, thrust: how === 'thrust' }, new THREE.Vector3());
    const fig = def.fig;
    if (hit) {
      sw.copy(hit.direction);
      fig.go(['hurt', .15, 'out'], ['kneel', .45, 'io'], ['deadF', .75, 'in']);
    } else if (how === 'left' || how === 'right') {
      fig.behead(sw);
      // the neck: two arteries under full pressure, beating down as the body empties
      G.gush({ at: fig.neckW, from: fig.chest, dur: 3.6, speed: 5.4, pulse: 1.9, strands: 4, spread: .13, width: .075, pool: true });
      G.gush({ at: fig.neckW, dir: sw, dur: .22, speed: 6.5, strands: 3, spread: .45, width: .04 });
      fig.go(['kneel', exec ? .3 : .55, 'io'], ['kneel', .35], ['deadF', .8, 'in']);
      G.bleed(fig.neckW, sw, 14, 6, .5);
    } else if (how === 'high') {
      G.gush({ at: fig.chest, dir: sw, dur: .5, speed: 7.5, strands: 5, spread: .6, width: .05 }); G.gush({ at: fig.chest, dir: new THREE.Vector3(sw.x * .4, 1, sw.z * .4), dur: 2.6, speed: 2.8, pulse: 1.8, strands: 2, spread: .2, width: .045, pool: true });
      G.bleed(fig.chest, sw, 20, 7.5, .7); fig.go(['reel', .28, 'out'], ['deadB', .85, 'in']);
    } else {
      G.gush({ at: fig.chest, dir: sw, dur: .4, speed: 7, strands: 3, spread: .25, width: .045 }); G.gush({ at: fig.chest, dir: new THREE.Vector3(-sw.x, .5, -sw.z), dur: 2.4, speed: 2.6, pulse: 1.8, strands: 2, spread: .2, width: .04, pool: true });
      G.bleed(fig.chest, sw, 14, 7, .35); fig.go(['hurt', .3, 'out'], ['kneel', .5, 'io'], ['deadF', .8, 'in']);
    }
    fig.fallen = true;
    const later = (delay,run)=>this.pending.push({at:this.time+delay,run});
    const back = how === 'high' ? -.5 : .5;
    later(1.15,() => G.pool(def.pos.x + Math.sin(def.yaw) * back, def.pos.z + Math.cos(def.yaw) * back, .5));
    sfx.at(def.pos,()=>sfx.kill()); if (!exec) att.recoverDur = .7; if (!att.bare) att.fig.setBloody(true); G.look.impact = 1.3; G.look.punch = 1;
    const last = def === this.a || !this.foes.some(f => f.alive && !f.spared);
    G.look.shake = 1; G.look.flash = .5; this.hitStop = .16; this.slow = this.mode==='Cinematic'? 2 : this.mode==='Realism'?0:last ? 1.5 : .5; G.look.invert = .09;
    fig.dropSword();
    later(.86,()=>G.puff(def.pos,16,1.5));
    const at = hit ? hit.point : how === 'left' || how === 'right' ? fig.neckW : fig.chest;
    G.burst('streak', at, 0xffffff, 5, .3, sw, 1.5); G.burst('streak', at, G.BLOOD, 7, .6, sw, 1.3); G.burst('ring', at, G.BLOOD, 1.2, .5, null, 4); G.inkSplash(at, sw, 26);
    if (!last) { this.emit('down', def); return; }
    this.over = { victor: att, loser: def, how, t: this.time, mercy: false }; this.emit('over', this.over);
    if (!exec) later(1.1,()=>{if(att.alive && att.state!=='done') att.flourish();});
  }
}

/* ---------- the opponent's mind ---------- */
export class AI {
  /** p: react, block, parry, dodge, aggr, mix, feint, thrust, track, punish, range */
  constructor(p) {
    this.courage = rnd(.25,.75)+.3*p.aggr; this.reads = []; this.p = p; this.I = { mx: 0, mz: 0, stance: null, attack: false, thrust: false, guard: false, dodge: false };
    this.seen = 0; this.plan = null; this.atkT = rnd(1.2, 2); this.strafe = 1; this.strafeT = 1; this.stT = 1;
    this.guardUntil = 0; this.queue = null; this.feintAt = 0; this.punished = null; this.flank = 0; this.engaged = false; this.inBind = false;
  }
  think(dt, me, foe, duel) {
    const I = this.I, p = this.p, time = duel.time;
    I.attack = I.thrust = I.dodge = I.low = false; I.stance = null; I.mx = I.mz = 0;
    this.engaged = !!this.queue || me.state === 'windup' || me.state === 'strike';
    if (!me.alive || duel.over || me.state === 'kneel' || foe.state === 'kneel' || me.spared) { I.guard = false; this.engaged = false; this.queue = null; return I; }
    if (me.state === 'bind') {                                           // lean in, or give ground
      if (!this.inBind) { this.inBind = true; this.bindPush = Math.random() < .3 + p.aggr * .55; this.bindLag = rnd(.1, .4); }
      I.mz = this.bindPush && me.t > this.bindLag ? 1 : 0; I.guard = false; return I;
    }
    this.inBind = false;
    const dist = Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z);

    // read an incoming attack once, then act on the read after a human delay
    if (foe.state === 'windup' && foe.atkId !== this.seen && dist < 4.2) {
      this.seen = foe.atkId;
      const history = foe.isPlayer ? (duel.history.reads ||= []) : this.reads;
      const key = foe.atk.thrust ? 'point' : foe.atk.dir;
      const repeated = history.filter(x=>x.key===key).length / 5;
      if (history.at(-1)?.id!==foe.atkId) history.push({key,id:foe.atkId});
      if (history.length>5) history.shift();
      const r = Math.random() - repeated * .34 * (p.track+.3), impact = time + foe.dur - foe.t;
      const need = foe.atk.thrust ? me.stance : MIRROR[foe.atk.dir], late = foe.atk.rip ? .5 : 1;
      if (r < p.parry * late) this.plan = { kind: 'parry', setAt: time + p.react, at: impact - rnd(.05, .15), stance: need };
      else if (r < (p.parry + p.block) * late) this.plan = { kind: 'block', setAt: time + p.react * rnd(.8, 1.4), stance: need, until: impact + .22 };
      else if (r < (p.parry + p.block + p.dodge) * late) this.plan = { kind: 'dodge', at: impact - .2, side: Math.random() < .5 ? 1 : -1 };
      else this.plan = Math.random() < .5 ? { kind: 'block', setAt: time + p.react, stance: me.stance, until: impact + .2 } : null;
    }
    if (this.plan && !this.plan.delayed) {
      const lag = me.condition.shock*.24;
      this.plan.delayed = true;
      if (this.plan.setAt) this.plan.setAt += lag;
      if (this.plan.at) this.plan.at = Math.max(this.plan.setAt||0,this.plan.at+lag);
    }
    const pl = this.plan;
    if (pl) {
      if (pl.kind === 'block' && time >= pl.setAt) { I.stance = pl.stance; this.guardUntil = pl.until; this.plan = null; this.queue = null; }
      else if (pl.kind === 'parry') {
        if (time >= pl.setAt) I.stance = pl.stance;
        if (time >= pl.at) { this.guardUntil = pl.at + .32; this.plan = null; this.queue = { dir: DIRS[Math.random() * 3 | 0], rip: true }; }
      } else if (pl.kind === 'dodge' && time >= pl.at) { I.dodge = true; I.mx = pl.side; this.plan = null; }
    }
    I.guard = time < this.guardUntil;
    if (this.feintAt && me.state === 'windup' && time >= this.feintAt) {
      this.feintAt = 0; I.guard = true; this.guardUntil = 0;
      const o = DIRS.filter(d => d !== me.stance); this.queue = { dir: o[Math.random() * 2 | 0] };
    }
    if (me.state !== 'idle') { if (me.state !== 'windup') this.feintAt = 0; return I; }
    if (I.guard || pl) return I;

    if (!this.desperate && me.condition.trauma>.82 && !duel.field && duel.mode!=='Dojo') {
      if (this.courage < .39 + duel.rep*.035) { duel.yieldFighter(me); return STILL; }
      this.desperate = true; this.queue = {thrust:true};
    }
    if (me.wounds && time-me.lastPosture < 1.25 && !this.queue) {
      I.mz = -.85; I.guard = true;
      I.stance = me.lastWound?.part.startsWith('right')?'right':'left'; return I;
    }
    // an opening: the foe reeling, broken, or caught recovering from a miss
    const open = foe.state === 'broken' || foe.state === 'stagger' || (foe.state === 'recover' && foe.dur > .45);
    if (open && !this.queue && this.punished !== foe.state + foe.atkId + (foe.t < .1)) {
      this.punished = foe.state + foe.atkId + (foe.t < .1);
      if (foe.state === 'broken' || Math.random() < p.punish) this.queue = { dir: DIRS[Math.random() * 3 | 0], now: true };
    }
    const q = this.queue;
    if (q) {
      if (dist > Math.max(1.38, (q.thrust ? .82 : .59) * me.fig.root.scale.x + .78 * me.fig.bladeLen + .75 * me.condition.mobility)) I.mz = 1;
      else if (!q.thrust && me.stance !== q.dir) I.stance = q.dir;
      else if (me.stanceT > .12) {
        if (q.thrust) I.thrust = true; else { I.attack = true; I.low = q.low || me.stance !== 'high' && Math.random() < .2; }
        this.feintAt = q.feint ? time + T.wind * rnd(.35, .5) : 0; this.queue = null;
      }
      return I;
    }
    // footwork: hold the measure, drift around it
    const mate = !duel.field && duel.ais.find(x => x !== this && x.engaged);             // two on one: only one blade comes in at a time
    const want = (p.range ?? 2.15) + (mate ? .8 : 0), hurt = me.posture > 68;
    if (dist > want + (hurt ? 1.2 : .25)) I.mz = hurt ? 0 : 1; else if (dist < want - .45 || hurt && dist < want + .8) I.mz = -1;
    if ((this.strafeT -= dt) < 0) { this.strafeT = rnd(1.2, 3.2); this.strafe = [1, -1, 0][Math.random() * 3 | 0]; }
    I.mx = !duel.field && this.flank && duel.standing.length > 1 ? this.flank * .8 : this.strafe * .55;
    if (!mate && this.atkT < .68 && this.atkT > .34 && dist < 2.8 && !hurt) {
      I.mz = this.atkT>.5 ? .86 : -.76; I.mx *= .35;
    }
    // guard: follow the foe's blade, or guess
    if ((this.stT -= dt) < 0) {
      this.stT = rnd(.45, 1.3);
      const s = Math.random() < p.track ? MIRROR[foe.stance] : DIRS[Math.random() * 3 | 0];
      if (s !== me.stance) I.stance = s;
    }
    // attack
    if (dist < T.reach + .9 && !hurt && !mate) this.atkT -= dt;
    if (this.atkT <= 0 && foe.alive) {
      this.atkT = (2.1 - 1.5 * p.aggr) * rnd(.6, 1.4) * (!duel.field && this.flank && duel.standing.length > 1 ? 1.6 : 1);
      if (foe.condition.leg > .25 && Math.random()<.55) this.queue = {dir:foe.condition.leftLeg>foe.condition.rightLeg?'right':'left',low:true};
      else if (foe.condition.arm>.3 && Math.random()<.6) this.queue = {dir:'high'};
      else if (Math.random() < p.thrust + (foe.guard ? .22 : 0)) this.queue = { thrust: true };
      else {
        const openDirs = DIRS.filter(d => MIRROR[d] !== foe.stance);
        const dir = Math.random() < p.mix ? openDirs[Math.random() * openDirs.length | 0] : DIRS[Math.random() * 3 | 0];
        this.queue = { dir, feint: Math.random() < p.feint };
      }
    }
    return I;
  }
}
