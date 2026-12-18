import { Vector3 } from 'three';

const V = () => new Vector3();
const clamp = x => Math.min(1, Math.max(0, x));

// Match the curvature and the tapered point of the rendered katana.
function along(out, frame, t) {
  out.lerpVectors(frame.base, frame.tip, t);
  if (frame.curve) {
    const point = Math.max(0, (t - .91) / .09);
    out.addScaledVector(frame.curve, .064 * t * (1 - t) - .009 * point);
  }
  return out;
}

// Collision spheres follow the posed joints, including crouching and footwork.
// Keep the same order for consecutive samples on each fighter.
export function sample(fig) {
  const zones = [], width = fig.root.scale.x;
  function zone(part, center, radius) {
    zones.push({ part, center: center.clone(), radius: radius * width });
  }
  function limb(part, start, end, radius, count) {
    for (let i = 1; i <= count; i++) zone(part, V().lerpVectors(start, end, i / count), radius);
  }
  const head = fig.headG.getWorldPosition(V());
  const hip = fig.chestG.getWorldPosition(V());
  zone('head', head, .114);
  zone('neck', V().lerpVectors(fig.neckW, head, .16), .074);
  zone('chest', fig.chest, .155);
  zone('abdomen', V().lerpVectors(hip, fig.chest, .31), .15);
  for (let i = 0; i < 2; i++) {
    const side = i ? 'right ' : 'left ';
    const [hip, knee, foot] = fig.legJ[i];
    zone(side + 'arm', fig.shW[i], .078);
    limb(side + 'arm', fig.shW[i], fig.elb[i], .065, 4);
    limb(side + 'forearm', fig.elb[i], fig.wri[i], .05, 5);
    limb(side + 'thigh', hip, knee, .094, 5);
    limb(side + 'shin', knee, foot, .064, 6);
  }
  const bodyCount = zones.length;
  const curve = new Vector3(0, 0, 1).transformDirection(fig.sword.matrixWorld);
  const edge = fig.keys[0]?.arc ? curve.clone() : null;
  curve.multiplyScalar(fig.blade.scale.z);
  const frame = { zones, bodyCount, edge, curve, base: fig.base.clone(), tip: fig.tip.clone() };
  for (let i = 0; i <= 40; i++) zone('steel', along(V(), frame, i / 40), .019 / width);
  return frame;
}

// Solve relative segment/sphere entry analytically in time. Along the blade,
// sample at <= 25 mm spacing. A thrust only penetrates with its point.
export function contact(before, after, target0, target1, dt, attack, yaw, steel = false) {
  if (!before || !target0 || dt <= 0) return null;
  const n = Math.max(1, Math.ceil(after.base.distanceTo(after.tip) / .025));
  const axis = V().subVectors(after.tip, after.base).normalize();
  const edge = attack.dir === 'high' ? new Vector3(0, -1, 0)
    : new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(attack.dir === 'left' ? -1 : 1);
  if (after.edge) edge.copy(after.edge);
  edge.addScaledVector(axis, -edge.dot(axis)).normalize();
  const p = V(), motion = V(), offset = V(), relative = V(), normal = V();
  let first = null;
  for (let i = attack.thrust && !steel ? n : 0; i <= n; i++) {
    const u = i / n;
    along(p, before, u);
    along(motion, after, u).sub(p);
    for (let j = attack.thrust && i < n ? target1.bodyCount : 0; j < (steel ? target1.zones.length : target1.bodyCount ?? target1.zones.length); j++) {
      const z = target1.zones[j], old = target0.zones[j].center;
      offset.subVectors(p, old);
      relative.subVectors(old, z.center).add(motion);
      const a = relative.lengthSq(), b = offset.dot(relative);
      const c = offset.lengthSq() - (z.radius + .011) ** 2;
      const disc = b * b - a * c;
      if (b >= 0 || disc < 0 || a < 1e-12) continue;
      const t = Math.max(0, (-b - Math.sqrt(disc)) / a);
      if (t > 1 || (first && t >= first.t)) continue;
      normal.copy(offset).addScaledVector(relative, t).normalize();
      const closing = -relative.dot(normal) / dt;
      const drive = relative.dot(attack.thrust ? axis : edge) / dt;
      const metal = z.part === 'steel';
      if (closing < .35 || (!metal && drive < .6)) continue;
      // A slicing edge still cuts at shallow incidence, but less deeply.
      const transverse = Math.sqrt(Math.max(0,a - relative.dot(axis) ** 2)) / dt;
      const alignment = clamp(drive / Math.max(.001, attack.thrust ? Math.sqrt(a)/dt : transverse));
      const speed = metal ? Math.min(18,closing) : Math.min(18, drive, Math.sqrt(closing * drive) * 1.2);
      first = { part: z.part, zone: j, t, speed, u, alignment,
        guardU: metal ? (j - target1.bodyCount) / 40 : null,
        normal: normal.clone(), slide: Math.sqrt(clamp(1 - closing ** 2 * dt ** 2 / a)), point: p.clone().addScaledVector(motion, t),
        direction: relative.clone().normalize() };
    }
  }
  return first;
}

// Gameplay tuning in SI units. Effective masses and tissue resistance are
// approximations, not clinical penetration or survival predictions.
export function injury(hit, thrust, bladeLength = 1, armor = false, force = 1) {
  const part = hit.part, limb = part.includes(' ');
  const energy = .5 * (thrust ? 1.25 : .72) * bladeLength * hit.speed ** 2 *
    (.4 + .6 * (hit.alignment ?? 1) ** 2) * (armor && part.endsWith('forearm') ? .36 : 1) * force;
  const resistance = { head: 100, neck: 42, chest: 95, abdomen: 85 }[part] || 70;
  const severity = clamp((energy * (thrust ? 1.55 : 1) - 1.5) / resistance);
  // Distinguish blood that reaches the surface from internal bleeding.
  const internal = (part === 'abdomen' || part === 'chest') ? severity * (thrust ? .78 : .43) : 0;
  const joint = limb && ((hit.zone - 4) % 21);
  const sever = !thrust && / arm$/.test(part) && joint <= 1 && energy > 94 && hit.alignment > .88;
  const fracture = !thrust && energy > 62 && /head|shin|arm|chest/.test(part);
  const tendon = limb && severity > .48 && [4,5,8,9,14,15,19,20].includes(joint);
  const artery = sever || severity > .66 && /neck|thigh| arm$/.test(part);
  const kind = sever ? 'severed' : fracture ? 'fracture' : tendon ? 'tendon injury' :
    artery ? 'arterial bleed' : severity < .22 ? 'graze' : limb ? 'muscle cut' : severity > .65 ? 'deep wound' : thrust ? 'puncture' : 'cut';
  const rate = (artery ? 158 : part === 'neck' ? 105 : part === 'head' ? 32 : limb ? 28 : 55) * severity ** 2;
  return { part, zone: hit.zone, severity, rate, external: rate * (1 - internal), energy, thrust, artery, tendon, fracture, sever, kind, label: part + ' · ' + kind };

}

export class Condition {
  constructor(wounds = []) {
    this.wounds = wounds.map(w => ({ ...w }));
    this.blood = 1; this.shock = 0;
    this.refresh();
  }
  refresh() {
    this.head = this.chest = this.abdomen = this.external = this.leftLeg = this.rightLeg = this.arm = this.leg = this.core = this.trauma = this.rate = 0;
    for (const w of this.wounds) {
      const s = w.severity * (w.tendon ? 1.32 : w.fracture ? 1.16 : 1);
      this.rate += w.rate;
      this.external += w.external ?? w.rate;
      if (['head', 'chest', 'abdomen'].includes(w.part)) this[w.part] += s;
      if (w.part.endsWith('arm')) this.arm += s * (w.part.startsWith('right') ? 1 : .68);
      else if (/shin|thigh/.test(w.part)) {
        this.leg += s;
        if (w.part.startsWith('left')) this.leftLeg += s;
        else this.rightLeg += s;
      }
      else this.core += s;
      this.trauma += s * (w.part === 'neck' || w.part === 'head' ? 1.5 : w.part.includes(' ') ? .62 : 1);
    }
  }
  add(w) { this.wounds.push(w); this.refresh(); }
  tick(dt, effort = 0) {
    // Small cuts gradually clot. Exertion increases loss from open wounds.
    const target = clamp(this.trauma * .42 + (1-this.blood)*1.9);
    this.shock += (target-this.shock) * (1-Math.exp(-dt*1.55));
    let changed = false;
    for (const w of this.wounds) {
      if (!w.rate || w.severity >= .28) continue;
      const decay = Math.exp(-dt * (.068 - .035 * clamp(effort)));
      w.rate *= decay;
      if (w.rate < .01) w.rate = 0;
      w.external = w.rate ? w.external * decay : 0; changed = true;
    }
    if (changed) this.refresh();
    this.blood *= Math.exp(-this.rate * (1 + .3 * clamp(effort)) * dt / 5000);
  }
  get strength() { return Math.max(.28, 1 - (1 - this.blood) * 1.7 - this.core * .23); }
  get grip() { return this.strength * Math.max(.4, 1 - this.arm * .48); }
  get mobility() { return this.strength * Math.max(.23, 1 - this.leg * .66); }
  get incapacitated() { return this.wounds.some(w=>w.sever) || this.blood < .65 || this.trauma >= 1.32 || this.wounds.some(w => w.part === 'right forearm' && w.severity >= .96) || this.arm >= 1.08 || this.leg >= 1.2; }
  treated() {
    return [...this.wounds].sort((a, b) => a.severity - b.severity).slice(1)
      .map(w => ({ ...w, rate: 0, external: 0, point: null, severity: w.severity * .65 }));
  }
}
