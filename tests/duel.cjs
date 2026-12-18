const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
(async () => {
  // The real posed Three.js rig and duel logic, with rendering/audio sinks.
  const THREE = await import('data:text/javascript;base64,' + fs.readFileSync('vendor/three.module.js').toString('base64'));
  const noop = () => {};
  const gfx = new Proxy({ look: {}, RING: 9 }, { get: (o, k) => o[k] ?? noop });
  const material = () => new THREE.MeshBasicMaterial();
  const env = vm.createContext({ THREE, G: gfx, sfx: gfx, setTimeout: noop,
    flat: material, toon: material, toonTex: material, canvasTex: noop, scene: new THREE.Scene(),
    Trail: class { push() {} }, footprint: noop, puff: noop, BLOOD: 0, FX: 1, wind: { x: 0, z: 0, gust: 0 },
    Vector3: THREE.Vector3 });
  function load(name, exports) {
    const code = fs.readFileSync('src/' + name + '.js', 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
    Object.assign(env, vm.runInContext('(()=>{'+code+'\nreturn {' + exports + '}})()', env, { filename: name }));
  }
  load('figure', 'Figure,POSE');
  load('contact', 'sample,contact,injury,Condition');
  load('duel', 'Duel,Fighter,AI');
  const { Fighter, Duel, Condition, contact, injury } = env;
  const still = { mx: 0, mz: 0 };
  function bout(distance, dir, defend = () => still, build = [1, 1]) {
    const a = new Fighter({ look: {} }, true), b = new Fighter({ look: { build } }, false);
    a.reset(0, 0, 0); b.reset(0, distance, Math.PI); a.fig.breath = b.fig.breath = 0;
    const events = [], duel = new Duel(a, [b], [{ think: () => defend(duel.time) }], e => events.push(e));
    const step = input => duel.step(1 / 60, { ...still, ...input });
    for (let i = 0; i < 20; i++) step();
    step(dir === 'thrust' ? { thrust: true } : { stance: dir === 'low' ? 'left' : dir, attack: true, low: dir === 'low' });
    for (let i = 0; i < 62; i++) step();
    return { a, b, events, duel, step };
  }
  for (const dir of ['high', 'left', 'right', 'low', 'thrust']) {
    // The distal edge at longer measure makes the deep slash used for replay.
    const close = bout(dir === 'left' ? 2.3 : 1.9, dir);
    assert.equal(close.b.wounds, 1, dir);
    assert.ok(bout(3.3, dir).events.includes('whiff'));
    if (dir === 'low') assert.ok(close.b.condition.mobility < .8);
    if (dir === 'high') assert.ok(close.b.condition.grip < .8);
    if (dir === 'left') {
      assert.ok(close.b.fig.openAbdomen);
      const fig = close.b.fig, snapshot = fig.snapshot();
      fig.restore({ ...snapshot, cuts: 0 }, snapshot, 0);
      assert.equal(fig.cuts[0].group.visible, false);
      fig.restore(snapshot, snapshot, 0);
      assert.equal(fig.cuts[0].group.visible, true);
      assert.ok(fig.cuts[0].point.toArray().every(Number.isFinite));
    }
  }
  const direct = bout(3.3, 'high');
  direct.a.atk = { thrust: true, dir: 'high' };
  direct.duel.resolve(direct.a, direct.b, { speed: 12, part: 'chest', zone: 2,
    point: direct.b.fig.chest.clone().add(new THREE.Vector3(0,0,-.14)), direction: new THREE.Vector3(0,0,1) });
  assert.ok(direct.duel.over?.loser === direct.b);
  assert.ok(!direct.b.fig.headless);
  console.log('PASS posed cuts, low strikes, decisive thrust, misses and single-hit enforcement');
  const block = bout(1.9, 'high', () => ({ ...still, stance: 'high', guard: true }));
  assert.ok(block.events.includes('block')); assert.equal(block.b.wounds, 0);
  const parry = bout(1.9, 'high', t => ({ ...still, guard: t > .69 }));
  assert.ok(parry.events.includes('parry')); assert.equal(parry.b.wounds, 0);
  const dodge = bout(1.9, 'thrust', t => ({ ...still, mx: t > .52 ? 1 : 0, dodge: t > .52 }));
  assert.equal(dodge.b.wounds, 0);
  console.log('PASS holding guard, timed parry and physical sidestep');
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const blade = y => ({ base: v(0,y,0), tip: v(0,y,1) });
  const zone = (part,y) => ({ part, center: v(0,y,.6), radius: .05 });
  const target = { zones: [zone('neck',0), zone('right forearm',.4)] };
  const sweep = (a,b,t0,t1) => contact(a,b,t0,t1,.05,{dir:'high'},0);
  const hit = sweep(blade(.8),blade(-.3),target,target);
  assert.equal(hit.part,'right forearm'); assert.ok(hit.t > 0 && hit.t < .5);
  assert.equal(sweep(blade(-.3),blade(.8),target,target),null);
  assert.equal(sweep(blade(.8),blade(.7),target,{zones:[zone('neck',-.1),zone('right forearm',.3)]}),null);
  const rotate = { base: v(0,0,0), tip: v(0,-.5,1) };
  const speedAt = z => {
    const t = { zones: [{ part: 'arm', center: v(0,-.08,z), radius: .04 }] };
    return sweep(blade(0),rotate,t,t).speed;
  };
  assert.ok(speedAt(.85) > 2 * speedAt(.25));
  console.log('PASS swept interception, retreat, back edge and velocity along the blade');
  const condition = new Condition();
  for (let i = 0; i < 4; i++) condition.add(injury({ part: 'left arm', speed: 3 }, false));
  assert.equal(condition.incapacitated, false);
  condition.add(injury({ part: 'abdomen', speed: 15 }, false));
  assert.equal(condition.incapacitated, false);
  for (let i = 0; i < 3600; i++) condition.tick(1/60);
  assert.ok(condition.incapacitated);
  const treated = new Condition(condition.treated());
  assert.equal(treated.rate, 0); assert.equal(treated.wounds.length, 4);
  assert.ok(treated.strength < 1 && treated.blood === 1);
  console.log('PASS superficial wounds, delayed collapse, treatment and persistent impairment');
  // Two opponents in the final duel. One falls, the other stays active,
  // and the survivor can still surrender from blood loss.
  const make = player => new Fighter({ look: {} }, player);
  const player = make(true), first = make(false), second = make(false);
  player.reset(0,0,0); first.reset(0,1.9,Math.PI); second.reset(2,2,Math.PI);
  const pair = new Duel(player,[first,second],[{think:()=>still},{think:()=>still}]);
  pair.step(1/60,still);
  player.atk = { thrust:true, dir:'high' };
  pair.resolve(player, first, {speed:12, part:'chest', zone:2, point:first.fig.chest.clone().add(v(0,0,-.14)),direction:v(0,0,1)});
  assert.equal(pair.over,null);
  second.condition.add(injury({part:'abdomen',speed:14},false));
  second.condition.blood=.6501;
  for (let i=0;i<60;i++) pair.step(1/60,still);
  assert.ok(pair.b === second && pair.awaiting && second.fig.swordGone);
  pair.spare(player); assert.ok(pair.over.victor === player);
  console.log('PASS two opponents, retargeting, delayed incapacitation, dropped sword and mercy');

  // Let the actual opponent close distance and finish a passive player.
  const passive = make(true), opponent = make(false);
  passive.reset(0,2.3,Math.PI); opponent.reset(0,-2.3,0);
  const ai = new env.AI({react:.3,block:0,parry:0,dodge:0,aggr:.8,mix:0,feint:0,thrust:1,track:0,punish:0});
  const fight = new Duel(passive,[opponent],[ai]);
  for (let i=0;i<1800 && !fight.over;i++) fight.step(1/60,still);
  assert.ok(fight.over?.victor === opponent);
  assert.ok(passive.wounds && passive.pos.toArray().every(Number.isFinite));
  console.log('PASS live opponent approach, attack and end of duel');
  for (const path of ['high', 'left', 'right', 'low', 'lowRight', 'thrust']) {
    const fig = make(true).fig;
    fig.breath = 0;
    const dir = path === 'low' ? 'left' : path === 'lowRight' ? 'right' : path;
    fig.snap(path === 'thrust' ? 'high' : dir);
    fig.attack(dir, path, .52, path === 'thrust');
    let last, peak = 0, lastSpeed = 0, moving = 0;
    for (let i = 0; i < 40; i++) {
      fig.update(1/60);
      const axis = fig.tip.clone().sub(fig.base).normalize();
      const rear = fig.wri[1].clone().addScaledVector(axis, -.15);
      assert.ok(rear.distanceTo(fig.wri[0]) < .001, path + ' grip');
      if (last && i > 15) {
        const velocity = fig.tip.clone().sub(last).multiplyScalar(60);
        const speed = velocity.length();
        assert.ok(Math.abs(speed - lastSpeed) < 5, path + ' discontinuity');
        peak = Math.max(peak, speed); lastSpeed = speed;
        if (fig.keys[0]?.arc && speed > 5) {
          const edge = v(0,0,1).transformDirection(fig.sword.matrixWorld);
          assert.ok(edge.dot(velocity.normalize()) > .86, path + ' edge');
          moving++;
        }
      }
      last = fig.tip.clone();
    }
    assert.ok(peak < 21 && lastSpeed < .6);
    if (path !== 'thrust') assert.ok(moving > 10 && peak > 12);
    fig.dropSword();
    const sword = fig.pieces[0], {a,b,length} = sword.rod;
    for (let i = 0; i < 240 && !sword.rest; i++) {
      fig.fallSword(sword, 1/60);
      assert.ok(a.p.y >= .037 && b.p.y >= .018);
      assert.ok(Math.abs(a.p.distanceTo(b.p) - length) < .004, path + ' rod length');
    }
    assert.ok(sword.rest, path + ' dropped sword');
  }
  console.log('PASS six weapon paths, cutting edge, two-hand grip and dropped sword contacts');

  for (const [build, blade] of [[[1.3,1.07],[1.05,1.7]], [[.95,1.02],[1.28,.8]], [[.88,.9],[1,1]]]) {
    const fig = new Fighter({ look: { build, blade } }, false).fig;
    fig.snap('left'); fig.attack('left','left',.52,false);
    for (let i=0;i<38;i++) {
      fig.update(1/60);
      assert.ok(Math.abs(fig.base.distanceTo(fig.tip) - .78 * blade[0]) < 1e-6);
      assert.ok(Math.abs(fig.wri[0].distanceTo(fig.wri[1]) - .15) < .001);
    }
    const held = fig.snapshot();
    fig.dropSword(); fig.update(1/60);
    const dropped = fig.snapshot();
    fig.restore(held,held,0); fig.update(0,true);
    assert.ok(fig.sword.parent === fig.weaponFrame);
    fig.restore(dropped,dropped,0); fig.update(0,true);
    assert.ok(fig.sword.parent === env.scene);
  }
  console.log('PASS rigid blade length, grip and replay across fighter builds');
  const graze = new Condition(), deep = new Condition(), active = new Condition();
  graze.add(injury({ part:'left arm', speed:6 }, false));
  const startRate = graze.rate;
  for (const c of [deep,active]) c.add(injury({part:'chest',speed:8},true));
  assert.ok(deep.external < deep.rate && deep.external > 0);
  for (let i=0;i<600;i++) { graze.tick(1/60); deep.tick(1/60); active.tick(1/60,1); }
  assert.ok(graze.rate < startRate && active.blood < deep.blood);
  const wrist = new Condition([injury({part:'right forearm',speed:16},false)]);
  assert.ok(wrist.incapacitated && !new Condition(wrist.treated()).incapacitated);
  console.log('PASS clotting, internal bleeding, exertion and grip failure');
  // New rules share the same rig and collision solver as live play.
  const woundAt = (part,zone,speed,alignment=1) => ({part,zone,speed,alignment,u:.83,
    point:v(0,1.25,1.7),direction:v(0,0,1)});
  const square=woundAt('left arm',4,18);
  assert.ok(injury(square,false).sever);
  assert.ok(!injury({...square,alignment:.36},false).sever);
  assert.ok(!injury({...square,zone:8},false).sever);
  const wristHit=woundAt('right forearm',13,13);
  assert.ok(injury(wristHit,false).tendon);
  assert.ok(injury(wristHit,false,1,true).severity < injury(wristHit,false).severity);
  const artery=new Condition([injury(woundAt('right thigh',36,14),false)]);
  artery.tick(.5);
  assert.ok(artery.shock>0 && artery.blood<1 && artery.wounds[0].artery);
  const testMode = (mode,count=1) => {
    const a=make(true), foes=Array.from({length:count},()=>make(false));
    a.reset(0,0,0);
    foes.forEach((f,i)=>f.reset(i*1.25,1.9,Math.PI));
    const d=new Duel(a,foes,foes.map(()=>({think:()=>still})),null,{mode,drill:'still'});
    d.step(1/60,still);
    a.atk={dir:'high',thrust:false};
    return d;
  };
  const practice=testMode('Dojo');
  practice.resolve(practice.a,practice.b,square);
  assert.equal(practice.score.hits,1); assert.equal(practice.b.wounds,0);
  const real=testMode('Realism');
  real.b.guard=true; real.b.stanceT=1;
  real.resolve(real.a,real.b,woundAt('abdomen',3,9));
  assert.equal(real.b.wounds,1);
  const lodged=testMode('Ladder');
  lodged.a.atk.thrust=true;
  lodged.resolve(lodged.a,lodged.b,woundAt('abdomen',3,8));
  assert.equal(lodged.a.state,'lodged');
  for(let i=0;i<16;i++)lodged.step(1/60,{mx:0,mz:-1});
  assert.equal(lodged.a.state,'recover');
  const field=testMode('Battlefield',3);
  assert.ok(field.foes[2].target===field.foes[1]);
  const targets=new Set();
  for(let i=0;i<3;i++){field.swap=true;field.step(1/60,still);targets.add(field.b);}
  assert.equal(targets.size,3);
  const mutual=testMode('Survival');
  mutual.a.condition.add(injury(woundAt('abdomen',3,13),false));
  mutual.a.condition.blood=.6501;
  mutual.a.atk.thrust=true;
  mutual.resolve(mutual.a,mutual.b,woundAt('chest',2,15));
  for(let i=0;i<145;i++) mutual.step(1/60,still);
  assert.ok(mutual.over.draw && !mutual.a.alive && !mutual.b.alive);
  const fallen=mutual.b.fig, snap=fallen.snapshot();
  assert.ok(snap.joints && snap.joints.hip.y>=.15);
  fallen.restore(snap,snap,.5);fallen.update(0,true);
  assert.ok(fallen.chest.toArray().every(Number.isFinite));
  console.log('PASS edge alignment, armor, shock, drill scoring, physical guards, lodged blade, free-for-all and mutual fall');
})().catch(e => { console.error(e); process.exitCode = 1; });
