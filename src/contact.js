import { Vector3 } from 'three';

const V = () => new Vector3();
const clamp = x => Math.min(1, Math.max(0, x));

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
  zone('head', head, .125);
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
  for (let i = 0; i <= 40; i++) zone('steel', V().lerpVectors(fig.base, fig.tip, i / 40), .019);
  return { zones, bodyCount, base: fig.base.clone(), tip: fig.tip.clone() };
}

// Solve relative segment/sphere entry analytically in time. Along the blade,
// sample at <= 25 mm spacing. A thrust only penetrates with its point.
export function contact(before, after, target0, target1, dt, attack, yaw, steel = false) {
  if (!before || !target0 || dt <= 0) return null;
  const n = Math.max(1, Math.ceil(after.base.distanceTo(after.tip) / .025));
  const axis = V().subVectors(after.tip, after.base).normalize();
  const edge = attack.dir === 'high' ? new Vector3(0, -1, 0)
    : new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(attack.dir === 'left' ? -1 : 1);
  edge.addScaledVector(axis, -edge.dot(axis)).normalize();
  const p = V(), motion = V(), offset = V(), relative = V(), normal = V();
  let first = null;
  for (let i = attack.thrust ? n : 0; i <= n; i++) {
    const u = i / n;
    p.lerpVectors(before.base, before.tip, u);
    motion.lerpVectors(after.base, after.tip, u).sub(p);
    for (let j = 0; j < (steel ? target1.zones.length : target1.bodyCount ?? target1.zones.length); j++) {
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
      if (closing < .35 || drive < .6) continue;
      // A slicing edge still cuts at shallow incidence, but less deeply.
      const speed = Math.min(18, drive, Math.sqrt(closing * drive) * 1.2);
      first = { part: z.part, zone: j, t, speed, u, point: p.clone().addScaledVector(motion, t),
        direction: relative.clone().normalize() };
    }
  }
  return first;
}

// Gameplay tuning in SI units. Effective masses and tissue resistance are
// approximations, not clinical penetration or survival predictions.
export function injury(hit, thrust, bladeLength = 1) {
  const part = hit.part, limb = part.includes(' ');
  const energy = .5 * (thrust ? 1.25 : .72) * bladeLength * hit.speed ** 2;
  const resistance = { head: 100, neck: 42, chest: 95, abdomen: 85 }[part] || 70;
  const severity = clamp((energy * (thrust ? 1.55 : 1) - 1.5) / resistance);
  const rate = (part === 'neck' ? 105 : part === 'head' ? 32 : limb ? 28 : 55) * severity ** 2;
  return { part, zone: hit.zone, severity, rate, energy, thrust, label: part + (severity > .65 ? ' · deep wound' : severity < .22 ? ' · graze' : thrust ? ' · puncture' : ' · cut') };
}

export class Condition {
  constructor(wounds = []) {
    this.wounds = wounds.map(w => ({ ...w }));
    this.blood = 1;
    this.refresh();
  }
  refresh() {
    this.leftLeg = this.rightLeg = this.arm = this.leg = this.core = this.trauma = this.rate = 0;
    for (const w of this.wounds) {
      const s = w.severity;
      this.rate += w.rate;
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
  tick(dt) { this.blood = Math.max(0, this.blood - this.rate * this.blood * dt / 5000); }
  get strength() { return Math.max(.28, 1 - (1 - this.blood) * 1.7 - this.core * .23); }
  get grip() { return this.strength * Math.max(.4, 1 - this.arm * .48); }
  get mobility() { return this.strength * Math.max(.23, 1 - this.leg * .66); }
  get incapacitated() { return this.blood < .65 || this.trauma >= 1.32 || this.arm >= 1.08 || this.leg >= 1.2; }
  treated() {
    return [...this.wounds].sort((a, b) => a.severity - b.severity).slice(1)
      .map(w => ({ ...w, rate: 0, point: null, severity: w.severity * .65 }));
  }
}
