/* ZAN — the figure: a posed ink-drawn swordsman. The sword is animated, the
   body follows it: hands by IK to the hilt, feet planted and stepping. */
import * as THREE from 'three';
import { toon, toonTex, canvasTex, flat, scene, Trail, footprint, puff, BLOOD, FX, wind } from 'zan/gfx';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- poses (fighter space: +Z ahead, +X own left, Y up) ---------- */
function P(h, d, o = {}) {
  return { h: V(...h), d: V(...d).normalize(), lean: o.lean || 0, twist: o.twist || 0, roll: o.roll || 0,
    hy: o.hy ?? .9, hz: o.hz || 0, nod: o.nod || 0, limp: o.limp || 0, kick: o.kick || 0, free: o.free || 0 };
}
const mir = p => ({ ...p, h: V(-p.h.x, p.h.y, p.h.z), d: V(-p.d.x, p.d.y, p.d.z), twist: -p.twist, roll: -p.roll });
export const POSE = {
  // the three guards
  high:  P([0, 1.6, .14], [0, .86, -.5], { hy: .9 }),
  left:  P([.2, 1.2, .24], [.34, .92, -.18], { twist: .3, hy: .88 }),
  // cuts: chamber -> through -> end
  highC: P([0, 1.7, -.04], [0, .45, -.9], { lean: -.1, hy: .92 }),
  highM: P([0, 1.55, .34], [0, .75, .66], { lean: .12, hy: .86, hz: .15 }),
  highE: P([0, 1.02, .52], [0, -.42, .9], { lean: .34, hy: .78, hz: .3 }),
  leftC: P([.34, 1.34, 0], [.7, .5, -.5], { twist: .8, hy: .88 }),
  leftM: P([.12, 1.24, .46], [.86, .04, .5], { twist: .05, lean: .12, hy: .84, hz: .15 }),
  leftE: P([-.26, 1.1, .4], [-.8, -.2, .56], { twist: -.7, lean: .24, hy: .8, hz: .3 }),
  lowM: P([.14, 1.03, .45], [.84, -.28, .48], { twist: .09, lean: .24, hy: .76, hz: .17 }),
  lowE: P([-.28, .96, .46], [-.82, -.34, .52], { twist: -.64, lean: .32, hy: .7, hz: .28 }),
  thrC:  P([-.2, 1.1, -.08], [.06, .04, 1], { twist: -.55, hy: .84, lean: .05 }),
  thrE:  P([-.02, 1.22, .66], [0, .02, 1], { twist: .3, lean: .36, hy: .76, hz: .42 }),
  // blocks: the blade meets the line of the cut
  bHigh: P([-.24, 1.6, .34], [.96, .26, .08], { lean: -.04, hy: .86 }),
  bLeft: P([.3, 1.02, .36], [.04, 1, .06], { twist: .15, hy: .84 }),
  // parry: the same line, thrown forward
  pHigh: P([-.2, 1.72, .5], [.94, .32, .1], { lean: .1, hy: .86, hz: .1 }),
  pLeft: P([.42, 1.12, .52], [.2, .96, .2], { twist: .25, lean: .08, hy: .84, hz: .1 }),
  // taking it
  reel:  P([-.36, 1.05, .08], [-.62, .34, .7], { lean: -.3, twist: -.4, hy: .84, nod: -.3 }),
  hurt:  P([-.2, .95, .2], [-.5, .1, .85], { lean: .3, twist: .45, hy: .78, nod: .4 }),
  broken:P([-.3, .62, .3], [-.5, -.6, .62], { lean: .5, hy: .66, nod: .6 }),
  kneel: P([-.3, .2, .42], [-.5, -.08, .86], { lean: .32, hy: .5, nod: .55 }),
  deadF: P([-.34, .05, .6], [-.5, 0, .86], { lean: 1.5, hy: .14, nod: .1, limp: 1 }),
  deadB: P([-.4, .05, -.2], [-.9, 0, -.3], { lean: -1.5, hy: .13, limp: 1 }),
  // ceremony
  flick: P([-.5, .95, .16], [-.55, -.72, .42], { twist: -.2, hy: .9 }),
  sheath:P([.2, .98, .04], [-.14, -.2, -.97], { twist: .28, hy: .92, lean: .06, nod: .15 }),
  bow:   P([-.3, .84, .26], [-.25, -.9, .35], { lean: .62, hy: .9, nod: .3 }),
  hurtH: P([-.22, 1.02, .14], [-.4, .3, .86], { lean: -.3, hy: .74, nod: -.45 }),
  hurtR: P([-.3, .98, .16], [-.6, .1, .8], { lean: .16, twist: -.65, roll: .3, hy: .76, nod: .3 }),
  rest:  P([-.26, .9, .2], [-.2, -.9, .4], { hy: .93 }),
  dodge: P([.1, 1.1, .2], [.5, .8, .2], { hy: .74, lean: .15 }),
  // the bind and what comes out of it
  bind:  P([-.04, 1.28, .5], [.5, .84, .2], { lean: .2, hy: .82, hz: .2 }),
  shove: P([0, 1.3, .66], [.62, .76, .16], { lean: .34, hy: .8, hz: .34 }),
  pommel:P([.04, 1.42, .62], [-.25, .55, -.8], { lean: .26, hy: .84, hz: .3, twist: .3 }),
  kick:  P([-.2, 1.2, .1], [.3, .9, -.3], { lean: -.22, hy: .9, kick: 1 }),
  // bare hands: both reach, take hold, and tear
  grab:  P([-.17, .98, .62], [0, 1, 0], { lean: .42, hy: .8, hz: .3, free: 1 }),
  rip:   P([-.36, 1.3, .04], [0, 1, 0], { lean: -.22, hy: .9, free: 1 }),
  grabH: P([-.11, 1.12, .6], [0, 1, 0], { lean: .38, hy: .82, hz: .3, free: 1 }),
  ripH:  P([-.14, 1.62, .2], [0, 1, 0], { lean: -.14, hy: .92, free: 1 }),
};
POSE.right = mir(POSE.left); POSE.rightC = mir(POSE.leftC); POSE.rightM = mir(POSE.leftM); POSE.rightE = mir(POSE.leftE);
POSE.lowRightM = mir(POSE.lowM); POSE.lowRightE = mir(POSE.lowE);
POSE.hurtL = mir(POSE.hurtR); POSE.bRight = mir(POSE.bLeft); POSE.pRight = mir(POSE.pLeft);

const clonePose = p => ({ ...p, h: p.h.clone(), d: p.d.clone() });
function slerpDir(out, a, b, t) {
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1), th = Math.acos(dot);
  if (th < 1e-3) return out.copy(b);
  const s = Math.sin(th); return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(b, Math.sin(t * th) / s);
}
function blend(out, a, b, t) {
  out.h.lerpVectors(a.h, b.h, t); slerpDir(out.d, a.d, b.d, t);
  for (const k of ['lean', 'twist', 'roll', 'hy', 'hz', 'nod', 'limp', 'kick', 'free']) out[k] = lerp(a[k], b[k], t);
}
const EASE = {
  lin: t => t, out: t => 1 - (1 - t) ** 3, in: t => t * t * t, io: t => t * t * (3 - 2 * t),
  back: t => { const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
  settle: t => { const c = 1.25; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
};

function twoBone(a, t, l1, l2, pole, mid, end) {
  _a.subVectors(t, a); let dist = _a.length(); const max = l1 + l2 - .002;
  if (dist < 1e-4) { _a.set(0, -1, 0); dist = 1e-4; }
  _a.multiplyScalar(1 / dist); dist = Math.min(dist, max);
  const proj = (l1 * l1 + dist * dist - l2 * l2) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - proj * proj));
  _b.copy(pole).addScaledVector(_a, -pole.dot(_a));
  if (_b.lengthSq() < 1e-6) _b.set(0, 0, 1); _b.normalize();
  mid.copy(a).addScaledVector(_a, proj).addScaledVector(_b, h);
  end.copy(a).addScaledVector(_a, dist);
}

const cyl = (rTop, rBot, seg = 10) => new THREE.CylinderGeometry(rTop, rBot, 1, seg).translate(0, .5, 0);
const GEO = {
  thigh: cyl(.118, .112), shin: cyl(.175, .12), upper: cyl(.082, .07), fore: cyl(.1, .084),
  torso: cyl(.215, .165, 12), skirt: cyl(.25, .175, 12), neck: cyl(.05, .055, 8),
  head: new THREE.SphereGeometry(.125, 14, 10), hand: new THREE.SphereGeometry(.046, 8, 6),
  hair: new THREE.SphereGeometry(.134, 14, 8, 0, Math.PI * 2, 0, Math.PI * .56),
  knot: new THREE.CylinderGeometry(.03, .04, .1, 6), kasa: new THREE.ConeGeometry(.37, .17, 14),
  band: new THREE.CylinderGeometry(.139, .139, .036, 14), foot: new THREE.BoxGeometry(.1, .06, .25).translate(0, 0, .045),
  blade: (() => { const g = new THREE.BoxGeometry(.012, .78, .046, 1, 6, 1).translate(0, .47, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > .85) { p.setZ(i, .019); p.setX(i, p.getX(i) * .3); } return g; })(),   // drawn to a point at the tip
  tsuba: new THREE.CylinderGeometry(.046, .046, .012, 10).translate(0, .075, 0),
  grip: new THREE.CylinderGeometry(.016, .019, .27, 8).translate(0, -.065, 0), saya: new THREE.CylinderGeometry(.022, .017, .8, 8),
  stump: new THREE.CylinderGeometry(.052, .052, .02, 8),
};
/* drawn cloth: pleats for the hakama, a weave for each kimono, rings for the straw hat */
const base = (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); };
const PAT = {
  pleat: () => canvasTex((c, w, h) => { base(c, w, h); for (let x = 6; x < w; x += 16) { c.fillStyle = 'rgba(0,0,0,.42)'; c.fillRect(x + Math.random() * 3, 0, 2.2, h); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(x + 4, 0, 5, h); } }, 128, 32),
  stripe: () => canvasTex((c, w, h) => { base(c, w, h); c.fillStyle = 'rgba(0,0,0,.3)'; for (let x = 0; x < w; x += 12) c.fillRect(x, 0, 3, h); }, 96, 16),
  check: () => canvasTex((c, w, h) => { base(c, w, h); c.fillStyle = 'rgba(0,0,0,.2)'; for (let x = 0; x < w; x += 16) for (let y = 0; y < h; y += 16) if ((x + y) / 16 % 2) c.fillRect(x, y, 16, 16); }, 128, 64),
  dots: () => canvasTex((c, w, h) => { base(c, w, h); c.fillStyle = 'rgba(0,0,0,.3)'; for (let x = 8; x < w; x += 16) for (let y = 8; y < h; y += 16) { c.beginPath(); c.arc(x + (y / 16 % 2) * 8, y, 3, 0, 6.3); c.fill(); } }, 128, 64),
  wave: () => canvasTex((c, w, h) => { base(c, w, h); c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 2; for (let y = 6; y < h; y += 12) for (let x = -8; x < w; x += 16) { c.beginPath(); c.arc(x + (y / 12 % 2) * 8, y + 6, 8, Math.PI, 0); c.stroke(); } }, 128, 48),
  bloom: () => canvasTex((c, w, h) => { base(c, w, h); for (let i = 0; i < 9; i++) { const x = Math.random() * w, y = Math.random() * h; c.fillStyle = 'rgba(120,0,20,.55)'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(x + Math.cos(k * 1.257) * 4, y + Math.sin(k * 1.257) * 4, 3, 0, 6.3); c.fill(); } } }, 128, 64),
  kasa: () => canvasTex((c, w, h) => { base(c, w, h); c.fillStyle = 'rgba(60,40,10,.4)'; for (let y = 3; y < h; y += 8) c.fillRect(0, y, w, 1.6); for (let x = 0; x < w; x += 16) { c.fillStyle = 'rgba(60,40,10,.22)'; c.fillRect(x, 0, 1.5, h); } }, 128, 64),
};
const patCache = {}; const pat = n => patCache[n] || (patCache[n] = PAT[n]());
/** polished steel: a bright bevelled edge, a wavering temper line, a dark spine, and the sky, the snow and the sun thrown back off it */
function steel() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uBlood: { value: 0 }, uFlare: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `
uniform float uBlood, uFlare; varying vec2 vUv; varying vec3 vN, vW;
void main(){
  float w=vUv.x, y=vUv.y;
  vec3 V=normalize(cameraPosition-vW), N=normalize(vN)*(gl_FrontFacing?1.:-1.), R=reflect(-V,N);
  // what the blade sees: snow below, cold sky above, the low red sun, a torch somewhere
  vec3 env=mix(vec3(.93,.92,.9),vec3(.5,.6,.78),smoothstep(-.25,.45,R.y));
  env+=vec3(1.6,.75,.4)*pow(max(dot(R,normalize(vec3(.08,.15,-.98))),0.),14.)+vec3(1.,.55,.2)*pow(max(R.x*R.x-.55,0.),2.)*1.2;
  float ham=.36+sin(y*46.)*.035+sin(y*17.+1.)*.03;
  vec3 col=mix(vec3(1.),vec3(.74,.78,.84),smoothstep(ham-.02,ham+.02,w))*(.62+.5*env);
  col=mix(col,vec3(1.25),smoothstep(.03,.0,abs(w-ham))*.7);
  // a hard streak of light that runs the length of the blade as it turns
  float g=fract(dot(V,vec3(.83,.21,.52))*2.2+dot(N,vec3(.3,.9,.2))*1.3);
  col+=vec3(1.5,1.55,1.7)*smoothstep(.09,0.,abs(y-g))*(1.-uBlood*.6);
  col=mix(col,vec3(.2,.22,.27),smoothstep(.86,.9,w)*.85);                          // the spine, inked
  vec3 bl=vec3(.62,.03,.09)*(.75+.5*env.b)+vec3(.9,.5,.5)*smoothstep(.09,0.,abs(y-g))*.5;
  col=mix(col,bl,uBlood*smoothstep(.02,.2,y)*(.7+.3*smoothstep(.9,.3,w)));
  col+=uFlare*vec3(.7,.75,.9);
  gl_FragColor=vec4(col*col,1.);
}` });
}
const L_TH = .46, L_SH = .45, L_UA = .3, L_FA = .29;

export class Figure {
  /** look: {gi, hakama, skin, hair, hat:'kasa'|'knot'|'band', band} */
  constructor(look) {
    this.root = new THREE.Group(); scene.add(this.root);
    const gi = this.gi = look.pattern ? toonTex(look.gi, pat(look.pattern)) : toon(look.gi), hk = toonTex(look.hakama, pat('pleat')), skin = toon(look.skin ?? 0xe8cfb4), dark = toon(0x1b1716);
    const add = (g, m, parent = this.root) => { const o = new THREE.Mesh(g, m); o.castShadow = true; parent.add(o); return o; };
    this.m = {
      torso: add(GEO.torso, gi), skirt: add(GEO.skirt, hk), neck: add(GEO.neck, skin),
      thL: add(GEO.thigh, hk), shL: add(GEO.shin, hk), thR: add(GEO.thigh, hk), shR: add(GEO.shin, hk),
      ftL: add(GEO.foot, dark), ftR: add(GEO.foot, dark),
      uaL: add(GEO.upper, gi), faL: add(GEO.fore, gi), uaR: add(GEO.upper, gi), faR: add(GEO.fore, gi),
      hdL: add(GEO.hand, skin), hdR: add(GEO.hand, skin),
      saya: add(GEO.saya, toon(look.saya ?? 0x3a1512)), stump: add(GEO.stump, flat(BLOOD)),
      stL: add(GEO.hand, flat(BLOOD)), stR: add(GEO.hand, flat(BLOOD)),
    };
    this.m.torso.scale.z = .64; this.m.skirt.visible = false;
    for (const k of ['thL', 'thR']) this.m[k].scale.x = this.m[k].scale.z = .72; for (const k of ['shL', 'shR']) this.m[k].scale.x = this.m[k].scale.z = .5;   // the legs inside the cloth
    this.m.stump.visible = this.m.stL.visible = this.m.stR.visible = false; this.m.stL.scale.setScalar(1.5); this.m.stR.scale.setScalar(1.5);
    // chest dressing: white under-collar, obi and its knot ride the torso
    this.chestG = new THREE.Group(); this.root.add(this.chestG);
    const white = toon(look.collar ?? 0xf1ece0), obi = toon(look.obi ?? 0x16130f);
    for (const sx of [-1, 1]) { const l = add(new THREE.BoxGeometry(.036, .34, .02), white, this.chestG); l.position.set(sx * .052, .33, .128); l.rotation.z = sx * .36; l.rotation.x = -.1; }
    const ob = add(new THREE.CylinderGeometry(.176, .172, .1, 12), obi, this.chestG); ob.scale.z = .68; ob.position.y = .02;
    const kn = add(new THREE.BoxGeometry(.1, .06, .04), obi, this.chestG); kn.position.set(.03, .02, .125);
    const sh = add(new THREE.BoxGeometry(.5, .035, .2), toon(look.gi), this.chestG); sh.position.set(0, .45, 0);     // squared shoulders
    if (look.crest != null) {                                    // the house mark, worn between the shoulders
      const cm = flat(look.crest, { side: THREE.DoubleSide }), r1 = add(new THREE.RingGeometry(.04, .058, 20), cm, this.chestG), r2 = add(new THREE.CircleGeometry(.022, 12), cm, this.chestG);
      for (const o of [r1, r2]) { o.position.set(0, .3, -.146); o.rotation.y = Math.PI; o.castShadow = false; }
    }
    // wounds are drawn where they were dealt
    this.cuts = [];
    this.headG = new THREE.Group(); this.root.add(this.headG);
    add(GEO.head, skin, this.headG);
    const ink = flat(0x15120f);
    for (const sx of [-1, 1]) {
      const e = add(new THREE.BoxGeometry(.032, .012, .01), ink, this.headG); e.position.set(sx * .046, .012, .118); e.castShadow = false;
      const b = add(new THREE.BoxGeometry(.046, .01, .01), ink, this.headG); b.position.set(sx * .046, .042, .116); b.rotation.z = -sx * .28; b.castShadow = false;
    }
    // the head is the signature: each fighter is known first by its outline
    const hairM = toon(look.hair ?? 0x18120f), H = this.headG, hat = look.hat || 'knot';
    const cap = () => { const h = add(GEO.hair, hairM, H); h.rotation.x = -.28; };
    if (hat === 'kasa') { const k = add(GEO.kasa, toonTex(0xc7ad72, pat('kasa')), H); k.position.y = .12; }
    else if (hat === 'knot') { cap(); const k = add(GEO.knot, hairM, H); k.position.set(0, .14, -.05); k.rotation.x = -.5; }
    else if (hat === 'long') {                              // loose hair to the shoulder blades, and a high tail
      cap(); const m = add(new THREE.CylinderGeometry(.125, .075, .46, 9), hairM, H); m.position.set(0, -.2, -.075); m.rotation.x = .16; m.scale.z = .6;
      const t = add(new THREE.CylinderGeometry(.03, .05, .3, 6), hairM, H); t.position.set(0, .2, -.1); t.rotation.x = -.9;
    } else if (hat === 'jingasa') {                         // a flat lacquered war hat with a gilt rim
      const k = add(new THREE.ConeGeometry(.31, .075, 18), toon(0x14110f), H); k.position.y = .125;
      const r = add(new THREE.TorusGeometry(.305, .014, 5, 20), flat(0xd9a93a), H); r.position.y = .09; r.rotation.x = Math.PI / 2;
      const kn = add(new THREE.SphereGeometry(.03, 8, 6), flat(0xd9a93a), H); kn.position.y = .165;
    } else if (hat === 'hood') {                            // wrapped in black to the eyes
      const h = add(new THREE.SphereGeometry(.142, 14, 10), toon(look.hood ?? 0x101012), H); h.scale.set(1, 1.06, 1.04);
      const sl = add(new THREE.BoxGeometry(.17, .034, .03), skin, H); sl.position.set(0, .014, .128);
      for (const sx of [-1, 1]) { const e = add(new THREE.BoxGeometry(.03, .012, .01), ink, H); e.position.set(sx * .045, .014, .146); }
      const n = add(new THREE.CylinderGeometry(.07, .1, .12, 8), toon(look.hood ?? 0x101012), H); n.position.y = -.14;
    }                                                       // 'bald': nothing at all
    if (look.band) { const b = add(GEO.band, flat(look.band), this.headG); b.position.y = .035; b.rotation.x = -.12; }
    this.sword = new THREE.Group(); this.root.add(this.sword);
    this.bladeMat = steel(); this.blade = add(GEO.blade, this.bladeMat, this.sword); this.blade.layers.set(FX); this.blade.renderOrder = 4;
    // a hair of ink behind the steel, so the blade still reads against snow
    const bk = add(new THREE.BoxGeometry(.003, .8, .064).translate(0, .465, 0), new THREE.MeshBasicMaterial({ color: 0x15120f, transparent: true, opacity: .85, depthWrite: false, fog: false }), this.sword); bk.layers.set(FX); bk.renderOrder = 3; bk.castShadow = false; const hb = add(new THREE.CylinderGeometry(.014, .014, .03, 6), toon(0xc9a24a), this.sword); hb.position.y = .095; hb.scale.z = 1.8; add(GEO.tsuba, dark, this.sword); add(GEO.grip, toon(look.grip ?? 0x2a2a30), this.sword);
    this.trail = new Trail(12, [.3, .34, .42], .5); this.glint = new Trail(10, [2.4, 2.4, 2.6], .95); this._g0 = V(); this._g1 = V();
    this.pose = clonePose(POSE.rest); this.from = clonePose(POSE.rest); this.keys = []; this.kt = 0;
    this.feet = [{ p: V(), from: V(), to: V(), t: -1, home: [.15, -.25] }, { p: V(), from: V(), to: V(), t: -1, home: [-.12, .24] }];
    this.pos = V(); this.yaw = 0; this.vel = V(); this.striking = false;
    this.tip = V(); this.base = V(); this.chest = V(); this.neckW = V(); this.headless = false; this.pieces = []; this.armOff = [false, false]; this.shW = [V(), V()]; this.swordGone = false;
    if (look.tails) this.tails = new Tails(look.tails, this.headG);
    if (look.coat != null) this.coat = new Coat(toon(look.coat, { side: THREE.DoubleSide })); this.pins = [V(), V(), V(), V()];
    this.elb = [V(), V()]; this.wri = [V(), V()]; this.sleeves = [0, 1].map(() => new Sleeve(toon(look.gi, { side: THREE.DoubleSide })));
    this.breath = Math.random() * 6; this.leanV = 0; this.rollV = 0; this.leanS = 0; this.rollS = 0; this.exert = 0;
    this.legJ = [[V(), V(), V()], [V(), V(), V()]]; this.waist = Array.from({ length: 14 }, () => V()); this.hakama = new Hakama(toonTex(look.hakama, pat('pleat'), { side: THREE.DoubleSide }));
    // build: height and bulk
    const [bw, bh] = look.build || [1, 1]; this.root.scale.set(bw, bh, bw); this.hakama.len *= bh; this.hakama.wide = bw;
    if (look.bareArms) { this.noSleeves = true; for (const k of ['uaL', 'faL', 'uaR', 'faR']) { this.m[k].material = skin; this.m[k].scale.x = this.m[k].scale.z = .82; } }
    const [bl, bz] = look.blade || [1, 1]; this.bladeLen = bl; for (const o of this.sword.children) if (o.layers.mask !== 1) o.scale.set(1, bl, bz);
  }
  dispose() {
    for (const mark of this.cuts) mark.group.traverse(o => {
      if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
    });
    scene.remove(this.root); scene.remove(this.trail.mesh); scene.remove(this.glint.mesh); for (const o of this.pieces) scene.remove(o.g); if (this.tails) scene.remove(this.tails.mesh); this.sleeves.forEach(c => scene.remove(c.mesh)); scene.remove(this.hakama.mesh); if (this.coat) scene.remove(this.coat.mesh); }
  // Store the impact in the struck segment's frame. Cancel the nonuniform
  // bone scale so the cut follows the skin without stretching with the IK.
  markWound(hit, wound) {
    const side = hit.part.startsWith('right') ? 'R' : 'L';
    const key = hit.part.split(' ').pop();
    const limb = { arm: 'ua', forearm: 'fa', shin: 'sh', thigh: 'th' }[key];
    const bone = limb ? this.m[limb + side] : key === 'head' ? this.headG :
      key === 'neck' ? this.m.neck : this.chestG;
    const group = new THREE.Group(), at = hit.point.clone();
    const local = bone.worldToLocal(at);
    const normal = local.clone();
    if (limb || key === 'neck') {
      normal.y = 0;
      normal.normalize();
      const radius = { arm: .089, forearm: .102, shin: .185, thigh: .18, neck: .06 }[key];
      local.copy(normal).multiplyScalar(radius).setY(THREE.MathUtils.clamp(local.y, .07, .93));
    } else if (key === 'head') {
      normal.normalize(); local.copy(normal).multiplyScalar(.132);
    } else {
      // Elliptical torso, narrower from front to back than shoulder to shoulder.
      const y = THREE.MathUtils.clamp(local.y, .045, .45);
      normal.set(local.x / .2, 0, local.z / .13).normalize();
      local.set(normal.x * .2, y, normal.z * .13);
      normal.set(normal.x / .2, 0, normal.z / .13).normalize();
    }
    group.position.copy(local);
    group.scale.set(1, 1, 1).divide(bone.scale);
    const surface = new THREE.Group();
    surface.quaternion.setFromUnitVectors(V(0, 0, 1), normal);
    group.add(surface); bone.add(group);
    const cut = new THREE.Group(); surface.add(cut);
    const dir = hit.direction.clone().applyQuaternion(surface.getWorldQuaternion(new THREE.Quaternion()).invert());
    cut.rotation.z = wound.thrust ? -.4 : Math.atan2(dir.y, dir.x);
    const s = wound.severity, wide = !limb && key !== 'head' && key !== 'neck';
    const length = (.038 + s * (wide ? .205 : .105)) * (wound.thrust ? .52 : 1);
    const depth = .007 + .029 * s;
    const add = (parent, geometry, color) => {
      const mesh = new THREE.Mesh(geometry, flat(color));
      parent.add(mesh); return mesh;
    };
    // Tapered ink silhouette, open dark centre, wet vermilion rim.
    for (const [color, width, height, z] of [[0x630d1b,1.18,1.65,0],[0xcd1828,1,1,.006],[0x330b17,.89,.56,.012]]) {
      const mark = add(cut, new THREE.SphereGeometry(1, 12, 6), color);
      mark.scale.set(length * width / 2, depth * height, .012); mark.position.z = z;
    }
    for (let i = 0; i < Math.ceil(6 * s); i++) {
      const drop = add(surface, new THREE.SphereGeometry(1, 6, 5), i % 2 ? 0x8d0d1e : 0xb71326);
      const x = Math.sin(17 * i + 1) * length * .32;
      drop.position.set(x, -.012 - .009 * i, .009);
      drop.scale.set(.005, (.015 + .025 * Math.abs(Math.sin(i))) * s, .006);
    }
    // A broad, deep abdominal slash can open the body wall. The folded
    // tissue stays attached to the torso and hangs below the incision.
    if (key === 'abdomen' && s > .64 && !wound.thrust && !this.openAbdomen) {
      this.openAbdomen = true;
      const tissue = new THREE.Group(); surface.add(tissue);
      tissue.scale.setScalar(.75 + .25 * s);
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * .047, y = -.082 - (i === 1 ? .06 : .012 * i);
        const curve = new THREE.CatmullRomCurve3([
          V(x - .036, 0, 0), V(x - .043, -.03, .047), V(x - .019, y, .07),
          V(x + .025, y + .016, .078), V(x + .017, -.026, .045), V(x + .04, 0, .002)
        ]);
        add(tissue, new THREE.TubeGeometry(curve, 24, .017, 8), 0x671424);
        const fold = add(tissue, new THREE.TubeGeometry(curve, 24, .013, 8), i === 1 ? 0xcc4852 : 0xa83446);
        fold.position.z = .006;
        const sheen = add(tissue, new THREE.TubeGeometry(curve, 24, .0026, 5), 0xf48e85);
        sheen.position.set(0, .004, .018);
      }
    }
    const mark = { group, point: group.getWorldPosition(V()) };
    this.cuts.push(mark);
    return mark.point;
  }
  setBloody(on) { this.bloody = on; this.bladeMat.uniforms.uBlood.value = on ? 1 : 0; }

  /** queue pose keys: [name|pose, seconds, ease] ...; replaces whatever was playing */
  go(...keys) { this.from = clonePose(this.pose); this.keys = keys.map(k => ({ p: typeof k[0] === 'string' ? POSE[k[0]] : k[0], d: Math.max(.001, k[1]), e: EASE[k[2] || 'out'] })); this.kt = 0; }
  snap(name) { this.pose = clonePose(POSE[name]); this.from = clonePose(this.pose); this.keys = []; }
  place(x, z, yaw) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.vel.set(0, 0, 0);
    for (const f of this.feet) { this.homeOf(f, f.p); f.t = -1; }
  }
  homeOf(f, out) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), hx = f.home[0], hz = f.home[1] + (f.home[1] > 0 ? this.pose.hz * 1.25 : this.pose.hz * .2);
    return out.set(this.pos.x + hx * c + hz * s, 0, this.pos.z - hx * s + hz * c);
  }

  update(dt, replay) {
    // pose track
    // Carry overshoot across pose keys so a fast swing never pauses for a frame.
    if (!replay && this.keys.length) this.kt += dt;
    while (!replay && this.keys.length) {
      const k = this.keys[0];
      const t = Math.min(1, this.kt / k.d); blend(this.pose, this.from, k.p, k.e(t));
      if (t >= 1) { this.from = clonePose(k.p); this.keys.shift(); this.kt -= k.d; } else break;
    }
    const p = this.pose, R = this.root;
    R.position.copy(this.pos); R.rotation.y = this.yaw;
    const ex = this.exert || 0; this.breath += dt * (1 + ex * 1.5);                // a pressed fighter breathes hard
    const br = Math.sin(this.breath * 1.7) * .006 * (1 + ex * 3.5) * (1 - p.limp);

    // feet: planted in the world, stepping when the body leaves them behind
    const sp = this.vel.length();
    for (let i = 0; i < 2 && !replay; i++) {
      const f = this.feet[i], o = this.feet[1 - i];
      const limp = Math.min(1, (i ? this.rightLeg : this.leftLeg) || 0);
      this.homeOf(f, _a).addScaledVector(this.vel, .13 - limp * .09);
      if (f.t >= 0) {
        f.t += dt / ((sp > 3.4 ? .11 : .17) + limp * .07); f.to.copy(_a);
        const t = Math.min(1, f.t); f.p.lerpVectors(f.from, f.to, t * t * (3 - 2 * t)); f.p.y = Math.sin(t * Math.PI) * (.09 - .065 * limp);
        if (t >= 1) { f.t = -1; f.p.y = 0; if (!p.limp) { footprint(f.p.x, f.p.z, this.yaw); if (sp > .5) puff(f.p, sp > 3.4 ? 5 : 2, .35 + Math.min(1, sp * .22)); } this.onStep && this.onStep(sp); }
      } else if (p.limp < .5) {
        const d = _b.subVectors(_a, f.p).setY(0).length();
        if (d > (o.t >= 0 ? .62 : .2 + (sp < .2 ? .12 : 0))) { f.t = 0; f.from.copy(f.p); f.to.copy(_a); }
      }
    }

    // joints, in fighter space
    // the body answers its own movement: it leans into a step and sways at rest
    const live = 1 - p.limp, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const vf = this.vel.x * sy + this.vel.z * cy, vl = this.vel.x * cy - this.vel.z * sy, kk = Math.min(1, dt * 9);
    // sprung, not eased: the trunk overshoots a stop and settles, as a body does
    const h = Math.min(dt, .033), tl = THREE.MathUtils.clamp(vf * .045, -.11, .15) * live, tr = THREE.MathUtils.clamp(-vl * .055, -.14, .14) * live;
    this.leanS += (95 * (tl - this.leanV) - 9.5 * this.leanS) * h; this.leanV += this.leanS * h; this.rollS += (95 * (tr - this.rollV) - 9.5 * this.rollS) * h; this.rollV += this.rollS * h;
    // the walk shows in the hips: weight goes over the planted foot, shoulders turn against the stride
    const f0 = this.feet[0].p, f1 = this.feet[1].p, shift = (f1.y - f0.y) * .4 * live;
    const stride = ((f1.x - f0.x) * sy + (f1.z - f0.z) * cy - .49) * live, counter = THREE.MathUtils.clamp(stride * .28, -.16, .16);
    const sw = Math.sin(this.breath * .9) * live;
    const hip = _j.hip.set(sw * .012 + shift, p.hy + br - Math.abs(this.rollV) * .12, p.hz);
    const lift = (this.feet[0].p.y + this.feet[1].p.y) * .25; hip.y += lift;
    const qC = _j.qC.setFromEuler(_e.set(p.lean + this.leanV + Math.sin(this.breath * 1.7) * .012 * ex, p.twist + sw * .025 - counter, p.roll + this.rollV - shift * .5, 'YXZ'));
    const qH = _j.qH.setFromEuler(_e.set(p.lean * .35, p.twist * .35, 0, 'YXZ'));
    const neck = _j.neck.set(0, .5, 0).applyQuaternion(qC).add(hip);
    const qHead = _j.qHead.setFromEuler(_e.set(p.lean * (p.limp ? 1 : .35) + p.nod, p.twist * .3, p.roll * .5, 'YXZ'));

    const M = this.m;
    this.chestG.position.copy(hip); this.chestG.quaternion.copy(qC);
    for (let i = 0; i < 4; i++) this.pins[i].set(-.2 + i * .1333, .43, -.125).applyQuaternion(qC).add(hip);
    M.torso.position.copy(hip).addScaledVector(_a.set(0, -.06, 0).applyQuaternion(qC), 1); M.torso.quaternion.copy(qC); M.torso.scale.y = .58;
    for (let i = 0; i < 14; i++) { const th = i / 14 * Math.PI * 2; this.waist[i].set(Math.cos(th) * .185, .04, Math.sin(th) * .15).applyQuaternion(qH).add(hip); }
    M.skirt.position.copy(hip).add(_a.set(0, .04, 0)); M.skirt.quaternion.copy(qH).multiply(_q.setFromAxisAngle(_c.set(1, 0, 0), Math.PI)); M.skirt.scale.y = .34;
    M.saya.position.copy(_a.set(.2, -.02, -.1).applyQuaternion(qH).add(hip)); M.saya.quaternion.copy(qH).multiply(_q.setFromEuler(_e.set(1.25, 0, .12)));
    seg(M.neck, neck, _a.set(0, .08, 0).applyQuaternion(qHead).add(neck));
    if (!this.headless) { this.headG.position.copy(_a.set(0, .17, .01).applyQuaternion(qHead).add(neck)); this.headG.quaternion.copy(qHead); }
    M.stump.position.copy(_a.set(0, .08, 0).applyQuaternion(qHead).add(neck)); M.stump.quaternion.copy(qHead);

    // legs
    const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
    for (let i = 0; i < 2; i++) {
      const sgn = i ? -1 : 1, f = this.feet[i];
      const hj = _j.a.set(sgn * .1, -.03, 0).applyQuaternion(qH).add(hip);
      const dx = f.p.x - this.pos.x, dz = f.p.z - this.pos.z;
      const ank = _j.b.set(dx * c + dz * s, f.p.y + .07, -dx * s + dz * c);
      if (i && p.kick > 0) ank.lerp(_c.set(-.08, .78, .92), p.kick);
      twoBone(hj, ank, L_TH, L_SH, _c.set(sgn * .35, .1, 1), _j.mid, _j.end);
      seg(i ? M.thR : M.thL, hj, _j.mid); seg(i ? M.shR : M.shL, _j.mid, _j.end);
      this.legJ[i][0].copy(hj); this.legJ[i][1].copy(_j.mid); this.legJ[i][2].copy(_j.end);
      const ft = i ? M.ftR : M.ftL; ft.position.copy(_j.end).setY(_j.end.y - .04); ft.rotation.set(0, sgn * .22 * (i ? .4 : 1.6), 0);
    }

    // sword and arms
    const grip = _j.grip.copy(p.h); grip.y += (hip.y - .9) * .8 + Math.sin(this.breath * 1.7) * .007 * live; grip.z += p.hz * .6; grip.x += sw * .012;
    const shR = _j.sR.set(-.2, .42, 0).applyQuaternion(qC).add(hip), shL = _j.sL.set(.2, .42, 0).applyQuaternion(qC).add(hip);
    twoBone(shR, grip, L_UA, L_FA, _c.set(-.6, -.8, -.35).applyQuaternion(qC), _j.mid, _j.end);
    if (!this.swordGone) grip.copy(_j.end);          // the sword never leaves the hand
    seg(M.uaR, shR, _j.mid); seg(M.faR, _j.mid, _j.end); M.hdR.position.copy(_j.end); M.stR.position.copy(shR);
    this.elb[1].copy(_j.mid); this.wri[1].copy(_j.end);
    const lh = _j.b.copy(grip).addScaledVector(p.d, -.15);
    if (p.free > .5) lh.set(-grip.x, grip.y, grip.z);
    if (p.limp > .5) lh.set(.34, .05, shL.z + .2);
    twoBone(shL, lh, L_UA, L_FA, _c.set(.6, -.8, -.35).applyQuaternion(qC), _j.mid, _j.end);
    seg(M.uaL, shL, _j.mid); seg(M.faL, _j.mid, _j.end); M.hdL.position.copy(_j.end); M.stL.position.copy(shL);
    this.elb[0].copy(_j.mid); this.wri[0].copy(_j.end);
    if (!this.swordGone) { this.sword.position.copy(grip); this.sword.quaternion.setFromUnitVectors(UP, p.d); }

    // world-space handles for the rules and the effects
    R.updateMatrixWorld(true);
    for (const mark of this.cuts) mark.point.setFromMatrixPosition(mark.group.matrixWorld);
    this.base.copy(grip).addScaledVector(p.d, .1).applyMatrix4(R.matrixWorld);
    this.tip.copy(grip).addScaledVector(p.d, .1 + .76 * this.bladeLen).applyMatrix4(R.matrixWorld);
    this.chest.set(0, .34, 0).applyQuaternion(qC).add(hip).applyMatrix4(R.matrixWorld);
    this.neckW.copy(neck).applyMatrix4(R.matrixWorld);
    if (this.coat) { for (const q of this.pins) q.applyMatrix4(R.matrixWorld); this.coat.update(dt, this.pins, this.pos, this.yaw); }
    this.shW[0].copy(shL).applyMatrix4(R.matrixWorld); this.shW[1].copy(shR).applyMatrix4(R.matrixWorld);
    if (this.tails) this.tails.update(dt);
    for (const q of this.waist) q.applyMatrix4(R.matrixWorld); for (const L of this.legJ) for (const q of L) q.applyMatrix4(R.matrixWorld);
    this.hakama.update(dt, this.waist, this.legJ, this.vel);
    for (let i = 0; i < 2; i++) this.sleeves[i].update(dt, this.elb[i].applyMatrix4(R.matrixWorld), this.wri[i].applyMatrix4(R.matrixWorld), !this.armOff[i] && !this.noSleeves);
    this.bladeMat.uniforms.uFlare.value = this.striking ? 1 : 0;          // steel flares as it moves
    this.trail.push(this.base, this.tip, this.striking, dt);
    this.glint.push(this._g0.lerpVectors(this.base, this.tip, .55), this._g1.lerpVectors(this.base, this.tip, .97), this.striking, dt);

    for (const o of this.pieces) {
      if (o.rest || replay) continue;
      o.v.y -= 9.8 * dt; o.g.position.addScaledVector(o.v, dt);
      if (o.roll) {
        if (o.g.position.y < o.h) { o.g.position.y = o.h; if (o.v.y < -1) o.v.y *= -.32; else o.v.y = 0; o.v.x *= 1 - 2.2 * dt; o.v.z *= 1 - 2.2 * dt; }
        const hs = Math.hypot(o.v.x, o.v.z); o.g.rotateOnWorldAxis(_a.set(o.v.z, 0, -o.v.x).normalize(), hs * dt / o.h || 0);
      } else {
        o.g.rotateOnWorldAxis(o.axis, o.spin * dt);
        if (o.g.position.y < o.h) {
          o.g.position.y = o.h;
          if (o.v.y < -2.2) { o.v.y *= -.25; o.v.x *= .5; o.v.z *= .5; o.spin *= .5; }
          else { o.rest = true; o.g.quaternion.setFromEuler(_e.set(Math.PI / 2, o.yaw, 0, 'YXZ')); puff(o.g.position, 4); }
        }
      }
    }
  }

  /** everything needed to draw this figure again later */
  snapshot() {
    return { x: this.pos.x, z: this.pos.z, yaw: this.yaw, vx: this.vel.x, vz: this.vel.z, pose: clonePose(this.pose), f0: this.feet[0].p.clone(), f1: this.feet[1].p.clone(),
      cuts: this.cuts.length, bloody: this.bloody, striking: this.striking, headless: this.headless, armOff: [...this.armOff], swordGone: this.swordGone, swordVis: this.sword.visible,
      pieces: this.pieces.map(o => ({ p: o.g.position.clone(), q: o.g.quaternion.clone() })) };
  }
  /** pose the figure between two snapshots (replay) */
  restore(A, B, k) {
    this.pos.set(lerp(A.x, B.x, k), 0, lerp(A.z, B.z, k)); this.vel.set(A.vx, 0, A.vz);
    let d = B.yaw - A.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw = A.yaw + d * k;
    blend(this.pose, A.pose, B.pose, k); this.keys.length = 0;
    this.feet[0].p.lerpVectors(A.f0, B.f0, k); this.feet[1].p.lerpVectors(A.f1, B.f1, k);
    this.cuts.forEach((mark, i) => { mark.group.visible = i < A.cuts; });
    this.setBloody(A.bloody);
    this.striking = A.striking; this.sword.visible = A.swordVis; const M = this.m;
    if (this.headless !== A.headless) { this.headless = A.headless; M.stump.visible = A.headless; (A.headless ? scene : this.root).add(this.headG); }
    if (this.swordGone !== A.swordGone) { this.swordGone = A.swordGone; (A.swordGone ? scene : this.root).add(this.sword); }
    for (let i = 0; i < 2; i++) if (this.armOff[i] !== A.armOff[i]) {
      this.armOff[i] = A.armOff[i]; for (const n of i ? ['uaR', 'faR', 'hdR'] : ['uaL', 'faL', 'hdL']) M[n].visible = !A.armOff[i]; (i ? M.stR : M.stL).visible = A.armOff[i];
    }
    this.pieces.forEach((o, i) => {
      const a = A.pieces[i], b = B.pieces[i] || a, loose = o.g !== this.headG && o.g !== this.sword;
      if (loose) o.g.visible = !!a;
      if (a) { o.g.position.lerpVectors(a.p, b.p, k); o.g.quaternion.slerpQuaternions(a.q, b.q, k); }
    });
  }

  /** the head leaves the shoulders */
  behead(dir) {
    if (this.headless) return; this.headless = true; this.m.stump.visible = true;
    this.headG.updateMatrixWorld(true); const g = this.headG; scene.attach(g);
    this.pieces.push({ g, roll: true, h: .125, v: V(dir.x * 2.6, 3.4, dir.z * 2.6) });
  }
  /** an arm comes off at the shoulder; side 0 = left, 1 = right */
  sever(side, dir) {
    if (this.armOff[side]) return false; this.armOff[side] = true;
    const M = this.m; for (const k of side ? ['uaR', 'faR', 'hdR'] : ['uaL', 'faL', 'hdL']) M[k].visible = false;
    (side ? M.stR : M.stL).visible = true;
    const g = new THREE.Group(), arm = new THREE.Mesh(GEO.upper, this.gi), hand = new THREE.Mesh(GEO.hand, M.hdL.material), cap = new THREE.Mesh(GEO.stump, M.stump.material);
    arm.scale.y = .56; arm.castShadow = true; hand.position.y = .6; g.add(arm, hand, cap);
    g.position.copy(this.shW[side]); g.rotation.x = Math.PI; scene.add(g);
    this.pieces.push({ g, h: .08, spin: 7, yaw: Math.random() * 6, axis: V(dir.z, 0, -dir.x).normalize(), v: V(dir.x * 2.2 + (Math.random() - .5), 2.8, dir.z * 2.2 + (Math.random() - .5)) });
    return true;
  }
  /** the sword falls from the hand */
  dropSword() {
    if (this.swordGone) return; this.swordGone = true; this.striking = false;
    this.root.updateMatrixWorld(true); scene.attach(this.sword);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.pieces.push({ g: this.sword, h: .03, spin: 3, yaw: this.yaw + 1.2, axis: V(c, 0, -s), v: V(-c * .8, .6, s * .8) });
  }
}

/* a hanging sleeve: a small cloth sheet pinned along the forearm */
/* the hakama: a full skirt of cloth hung from the waist, thrown about by the legs inside it */
class Hakama {
  constructor(mat) {
    const C = 14, Rw = 8; this.C = C; this.R = Rw; this.pts = Array.from({ length: C * Rw }, () => ({ p: V(), q: V() }));
    this.pos = new Float32Array((C + 1) * Rw * 3); const uv = new Float32Array((C + 1) * Rw * 2), idx = [];
    for (let r = 0; r < Rw; r++) for (let c = 0; c <= C; c++) { uv[(r * (C + 1) + c) * 2] = c / C * 5; uv[(r * (C + 1) + c) * 2 + 1] = 1 - r / (Rw - 1); }
    for (let r = 0; r < Rw - 1; r++) for (let c = 0; c < C; c++) { const a = r * (C + 1) + c; idx.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; scene.add(this.mesh); this.init = false; this.t = 0;
    this.len = .118; this.wide = 1; this.hw = r => 2 * Math.PI * (.172 + r * .026) / C * this.wide;           // drop per row; ring spacing widens toward the hem
  }
  update(dt, waist, legs, vel) {
    dt = Math.min(dt, .033); this.t += dt; const { C, R: Rw, pts: P } = this;
    if (!this.init || P[0].p.distanceToSquared(waist[0]) > .5) {
      let cx = 0, cz = 0; for (const w of waist) { cx += w.x / C; cz += w.z / C; }
      for (let r = 0; r < Rw; r++) for (let c = 0; c < C; c++) { const o = P[r * C + c], w = waist[c], k = 1 + r * .13; o.p.set(cx + (w.x - cx) * k, Math.max(.03, w.y - r * this.len), cz + (w.z - cz) * k); o.q.copy(o.p); }
      this.init = true;
    }
    // cloth is worn, not towed: most of the body's travel carries it along, the rest it has to catch up
    let mx = 0, mz = 0; for (const w of waist) { mx += w.x / C; mz += w.z / C; }
    if (this.lx !== undefined) { const dx = (mx - this.lx) * .6, dz = (mz - this.lz) * .6; for (let i = C; i < P.length; i++) { const o = P[i]; o.p.x += dx; o.q.x += dx; o.p.z += dz; o.q.z += dz; } }
    this.lx = mx; this.lz = mz;
    for (let c = 0; c < C; c++) P[c].p.copy(waist[c]);
    const g = 11 * dt * dt, wf = (.15 + wind.gust * 1.5) * dt * dt;
    for (let i = C; i < P.length; i++) { const o = P[i]; _c.subVectors(o.p, o.q).multiplyScalar(.93); o.q.copy(o.p); o.p.add(_c); o.p.y -= g * 1.5; o.p.x += wf * wind.x * (1 + Math.sin(this.t * 2.3 + i) * .5); o.p.z += wf * wind.z; }
    for (let k = 0; k < 3; k++) {
      for (let r = 1; r < Rw; r++) for (let c = 0; c < C; c++) {
        const i = r * C + c, o = P[i].p, up = P[i - C].p; _c.subVectors(o, up); let l = _c.length() || 1e-4; o.copy(up).addScaledVector(_c, this.len / l);
        const a = P[r * C + (c + C - 1) % C].p; _c.subVectors(o, a); l = _c.length() || 1e-4;
        // cloth resists stretch, not folding: neighbours may close up into pleats but never pull past their width
        const hw = this.hw(r), want = l > hw ? hw : l < hw * .5 ? hw * .5 : l, e = (l - want) / l * .5; a.addScaledVector(_c, e); o.addScaledVector(_c, -e);
        const top = P[c].p.y - r * this.len * .5; if (o.y > top) o.y = top;               // and it hangs: it cannot fly up past a fan
      }
      // the legs: nothing of the cloth may sit inside a thigh or shin
      for (let i = C; i < P.length; i++) {
        const o = P[i].p;
        for (let L = 0; L < 2; L++) for (let s = 0; s < 2; s++) {
          const a = legs[L][s], b = legs[L][s + 1]; _c.subVectors(b, a); const t = THREE.MathUtils.clamp(_d.subVectors(o, a).dot(_c) / (_c.lengthSq() || 1e-4), 0, 1);
          _d.copy(a).addScaledVector(_c, t); _c.subVectors(o, _d); const d = _c.length() || 1e-4, rad = s ? .105 : .12; if (d < rad) o.addScaledVector(_c, (rad - d) / d);
        }
        if (o.y < .03) o.y = .03;
      }
    }
    for (let r = 0; r < Rw; r++) for (let c = 0; c <= C; c++) { const q = P[r * C + c % C].p, o = (r * (C + 1) + c) * 3; this.pos[o] = q.x; this.pos[o + 1] = q.y; this.pos[o + 2] = q.z; }
    const ge = this.mesh.geometry; ge.attributes.position.needsUpdate = true; ge.computeVertexNormals();
  }
}

/* a kimono sleeve: a deep pouch of cloth hung the length of the forearm */
class Sleeve {
  constructor(mat) {
    const C = 4, Rw = 6; this.C = C; this.R = Rw; this.pts = Array.from({ length: C * Rw }, () => ({ p: V(), q: V() }));
    this.pos = new Float32Array(C * Rw * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx = []; for (let r = 0; r < Rw - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c; idx.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; scene.add(this.mesh); this.init = false; this.t = 0;
  }
  update(dt, elbow, wrist, on) {
    this.mesh.visible = on; if (!on) return; dt = Math.min(dt, .033); this.t += dt;
    const { C, R: Rw, pts: P } = this, pin = c => _b.lerpVectors(elbow, wrist, -.08 + c / (C - 1) * 1.02).setY(_b.y - .07), w = elbow.distanceTo(wrist) * 1.02 / (C - 1), L = .068;
    if (!this.init || P[0].p.distanceToSquared(pin(0)) > .5) { for (let i = 0; i < P.length; i++) { P[i].p.copy(pin(i % C)); P[i].p.y -= (i / C | 0) * L; P[i].q.copy(P[i].p); } this.init = true; }
    for (let c = 0; c < C; c++) P[c].p.copy(pin(c));
    const g = 12 * dt * dt, wf = (.2 + wind.gust * 2) * dt * dt;
    for (let i = C; i < P.length; i++) { const o = P[i]; _c.subVectors(o.p, o.q).multiplyScalar(.94); o.q.copy(o.p); o.p.add(_c); o.p.y -= g; o.p.x += wf * wind.x; o.p.z += wf * wind.z; if (o.p.y < .03) o.p.y = .03; }
    for (let k = 0; k < 3; k++) for (let r = 1; r < Rw; r++) for (let c = 0; c < C; c++) {
      const i = r * C + c, o = P[i].p, up = P[i - C].p; _c.subVectors(o, up); let l = _c.length() || 1e-4; o.copy(up).addScaledVector(_c, L / l);
      if (c > 0) { const a = P[i - 1].p; _c.subVectors(o, a); l = _c.length() || 1e-4; const e = (l - w * (1 - r * .04)) / l * .5; a.addScaledVector(_c, e); o.addScaledVector(_c, -e); }
    }
    for (let i = 0; i < P.length; i++) { this.pos[i * 3] = P[i].p.x; this.pos[i * 3 + 1] = P[i].p.y; this.pos[i * 3 + 2] = P[i].p.z; }
    const ge = this.mesh.geometry; ge.attributes.position.needsUpdate = true; ge.computeVertexNormals();
  }
}

/* a long coat: a sheet pinned across the shoulders, kept off the back and legs */
class Coat {
  constructor(mat) {
    const C = 4, Rw = 7; this.C = C; this.R = Rw; this.pts = Array.from({ length: C * Rw }, () => ({ p: V(), q: V() }));
    this.pos = new Float32Array(C * Rw * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx = []; for (let r = 0; r < Rw - 1; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c; idx.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; scene.add(this.mesh); this.init = false; this.t = 0;
  }
  update(dt, pins, pos, yaw) {
    dt = Math.min(dt, .033); this.t += dt; const { C, R: Rw, pts: P } = this, fx = Math.sin(yaw), fz = Math.cos(yaw);
    if (!this.init || P[0].p.distanceToSquared(pins[0]) > .6) { for (let i = 0; i < P.length; i++) { P[i].p.copy(pins[i % C]); P[i].p.y -= (i / C | 0) * .13; P[i].q.copy(P[i].p); } this.init = true; }
    for (let c = 0; c < C; c++) P[c].p.copy(pins[c]);
    for (let i = C; i < P.length; i++) {
      const o = P[i]; _c.subVectors(o.p, o.q).multiplyScalar(.95); o.q.copy(o.p); o.p.add(_c); o.p.y -= 10 * dt * dt;
      const wf = (.3 + wind.gust * 2.4 + Math.sin(this.t * 2.1 + i) * .6) * dt * dt; o.p.x += wf * wind.x; o.p.z += wf * wind.z; if (o.p.y < .04) o.p.y = .04;
    }
    for (let k = 0; k < 3; k++) for (let r = 1; r < Rw; r++) for (let c = 0; c < C; c++) {
      const i = r * C + c, o = P[i].p, up = P[i - C].p; _c.subVectors(o, up); let l = _c.length() || 1e-4; o.copy(up).addScaledVector(_c, .13 / l);
      if (c > 0) { const a = P[i - 1].p; _c.subVectors(o, a); l = _c.length() || 1e-4; const e = (l - (.133 + r * .012)) / l * .5; a.addScaledVector(_c, e); o.addScaledVector(_c, -e); }
      const lz = (o.x - pos.x) * fx + (o.z - pos.z) * fz, lim = -.15 - r * .012;      // never through the wearer
      if (lz > lim) { o.x -= (lz - lim) * fx; o.z -= (lz - lim) * fz; }
    }
    for (let i = 0; i < P.length; i++) { this.pos[i * 3] = P[i].p.x; this.pos[i * 3 + 1] = P[i].p.y; this.pos[i * 3 + 2] = P[i].p.z; }
    const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  }
}

/* headband tails: two verlet ribbons that trail every movement */
class Tails {
  constructor(color, head) {
    this.head = head; this.n = 6; this.r = [0, 1].map(() => Array.from({ length: 6 }, () => ({ p: V(), q: V() })));
    this.pos = new Float32Array(2 * 6 * 2 * 3); const idx = [];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) { const a = (r * 6 + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }));
    this.mesh.layers.set(FX); this.mesh.frustumCulled = false; scene.add(this.mesh); this.init = false; this.t = 0;
  }
  update(dt) {
    const h = this.head; h.updateMatrixWorld(true); dt = Math.min(dt, .033);
    for (let r = 0; r < 2; r++) {
      const pts = this.r[r]; _a.set(r ? -.035 : .035, .03, -.138).applyMatrix4(h.matrixWorld);
      if (!this.init) for (const o of pts) { o.p.copy(_a); o.q.copy(_a); }
      pts[0].p.copy(_a);
      for (let i = 1; i < 6; i++) {
        const o = pts[i]; _b.subVectors(o.p, o.q).multiplyScalar(.965); o.q.copy(o.p);
        o.p.add(_b); o.p.y -= 9 * dt * dt; const wf = (.3 + wind.gust * 3 + Math.sin(this.t * 2.3 + i + r) * .7) * dt * dt; o.p.x += wf * wind.x; o.p.z += wf * wind.z;
        if (o.p.y < .02) o.p.y = .02;
      }
      for (let k = 0; k < 3; k++) for (let i = 1; i < 6; i++) {
        const a = pts[i - 1].p, b = pts[i].p; _b.subVectors(b, a); const l = _b.length() || 1e-4; b.copy(a).addScaledVector(_b, .085 / l);
      }
      for (let i = 0; i < 6; i++) {
        const o = (r * 6 + i) * 6, q = pts[i].p, w = .02 + i * .002;
        this.pos[o] = q.x; this.pos[o + 1] = q.y + w; this.pos[o + 2] = q.z; this.pos[o + 3] = q.x; this.pos[o + 4] = q.y - w; this.pos[o + 5] = q.z;
      }
    }
    this.init = true; this.t = (this.t || 0) + dt; this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
const _j = { hip: V(), neck: V(), a: V(), b: V(), mid: V(), end: V(), grip: V(), sR: V(), sL: V(),
  qC: new THREE.Quaternion(), qH: new THREE.Quaternion(), qHead: new THREE.Quaternion() };
function seg(mesh, a, b) {
  mesh.position.copy(a); _d.subVectors(b, a); const l = _d.length() || 1e-4;
  mesh.quaternion.setFromUnitVectors(UP, _d.multiplyScalar(1 / l)); mesh.scale.y = l;
}
