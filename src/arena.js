import * as THREE from 'three';

// Static joinery, reeds and paving share draw calls. Only cuttable props move individually.
const palettes = {
  snow:    [0xffffff,0xd6dce3,0xffe6c2,2.35,1.42,61,0],
  bamboo:  [0x929577,0xaebaa1,0xfff3bb,1.75,1.18,30,.22],
  village: [0x8c8582,0x8c9aa9,0xb2cdeb,1.65,1.34,34,.5],
  temple:  [0xc2b5a1,0xe3c8ad,0xffc188,2.1,1.32,54,.1],
  moon:    [0x7d887b,0x465572,0xa3ceff,1.9,.88,43,1]
};
const V = THREE.Vector3;
export class Arena {
  constructor(scene,ground,key,hemi,snow,sky,winter) {
    Object.assign(this,{scene,ground,key,hemi,snow,sky,winter});
    this.cache = {};
  }
  set(name) {
    if (this.active) this.active.group.visible=false;
    this.name=name;
    const [floor,fog,sun,strength,ambient,range,dark]=palettes[name];
    this.ground.material.color.set(floor);
    this.scene.fog.color.set(fog);
    this.range=range; this.strength=strength;
    this.key.color.set(sun); this.key.intensity=strength;
    this.hemi.intensity=ambient; this.sky.value=dark;
    this.snow.visible=name==='snow';
    for (const obj of this.winter) obj.visible=name==='snow';
    this.active=this.cache[name] ||= this.build(name);
    this.active.group.visible=true;
    for (const p of this.active.props) {
      p.angle=null; p.g.rotation.set(0,0,0); p.g.position.y=.38;
      p.g.visible=true; p.force=0;
    }
  }
  build(name) {
    const group=new THREE.Group(), props=[], batches=new Map();
    this.scene.add(group);
    let seed=92831;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const shapes={box:new THREE.BoxGeometry(),pole:new THREE.CylinderGeometry(.5,.53,1,7),leaf:new THREE.OctahedronGeometry(.5)};
    const obj=new THREE.Object3D();
    function part(type,color,x,y,z,w,h,d,ry=0,rz=0,rx=0) {
      obj.position.set(x,y,z); obj.rotation.set(rx,ry,rz,'YXZ'); obj.scale.set(w,h,d); obj.updateMatrix();
      const k=type+color;
      if (!batches.has(k)) batches.set(k,{type,color,items:[]});
      batches.get(k).items.push(obj.matrix.clone());
    }
    const wood=0x50382a, tile=0x33383e, light=0xffce80, red=0x92372a;
    const box=(...a)=>part('box',...a);
    if(name==='village'||name==='temple') {
      const temple=name==='temple',count=temple?4:12;
      for(let i=0;i<count;i++) {
        const a=i*2*Math.PI/count, c=Math.cos(a),s=Math.sin(a);
        const r=temple?15:12+rand()*2;
        const local=(color,x,y,z,w,h,d,rx=0)=>box(color,s*(r+z)+c*x,y,c*(r+z)-s*x,w,h,d,a,0,rx);
        const w=temple?10:5.8, height=temple?4.2:2.8+rand();
        local(temple?red:wood,0,height/2,0,w,height,4);
        for(const side of [-1,1]) {
          local(tile,0,height+.5,side*1.48,w+1.4,.24,3.5,side*.46);
          local(wood,0,height-.28,side*3,w+1.5,.14,.24);
          local(temple?red:wood,side*(w/2-.18),height/2,-2.6,.24,height,.24);
          local(light,side*w*.26,1.63,-2.05,w*.29,1.38,.06);
          for(let j=-3;j<=3;j++) local(wood,side*w*.26+j*w*.045,1.63,-2.11,.045,1.44,.08);
        }
        local(tile,0,height+1.26,0,w+1.6,.3,.31);
        local(wood,0,1.63,-2.14,w,.1,.08);
        local(wood,0,.19,-2.32,w,.38,1.45);
        if(temple) for(let j=0;j<5;j++) local(0x7c7870,0,.28-j*.055,-3-j*.36,6,.17,.41);
      }
      if(temple) for(let i=-10;i<=10;i++) {
        box(0x857d70,i,.002,0,.014,.002,21);
        box(0x857d70,0,.002,i,21,.002,.014);
      }
      for(let i=0;i<16;i++) {
        const x=Math.sin(i*Math.PI/8)*9.7,z=Math.cos(i*Math.PI/8)*9.7;
        part('pole',0x504943,x,.54,z,.24,1.08,.24);
        box(light,x,1.29,z,.36,.46,.36); box(tile,x,1.57,z,.68,.12,.68);
        part('leaf',tile,x,1.65,z,.92,.45,.92);
      }
    }
    if(name==='moon'||name==='bamboo') {
      const forest=name==='bamboo';
      for(let i=0;i<(forest?480:2600);i++) {
        const a=rand()*6.283,r=8.7+rand()**1.6*20,x=r*Math.sin(a),z=r*Math.cos(a);
        if(forest) {
          const h=6+rand()*8, width=.08+rand()*.18;
          part('pole',i%3?0x344332:0x637453,x,h/2,z,width,h,width);
          for(let j=1;j<h;j++) part('pole',0x243529,x,j,z,width*1.17,.054,width*1.17);
          for(let j=0;j<7;j++) part('leaf',0x506344,x+rand()-.5,2+rand()*6,z,.16,1.6,.34,a,j*.5);
        } else {
          const h=.32+rand()*.92;
          part('leaf',i%3?0x5c694f:0x909276,x,h/2,z,.07,h,.1,a,.34);
          part('leaf',0xede2be,x-.16*h*Math.cos(a),h,z+.16*h*Math.sin(a),.065,.38,.09,a,.46);
        }
      }
    }
    const plant=name==='bamboo'||name==='moon';
    const trunk=new THREE.CylinderGeometry(.048,.062,1,8);
    const mat=new THREE.MeshLambertMaterial({color:plant?0x536739:wood});
    const leaf=new THREE.OctahedronGeometry(.5), foliage=new THREE.MeshLambertMaterial({color:0x758450});
    for(let i=0;i<(plant?18:8);i++) {
      const a=i*2.4, r=plant?5.1+rand()*3.1:7.6;
      const x=r*Math.sin(a),z=r*Math.cos(a),h=plant?1.5+rand()*2.6:1.24;
      part('pole',plant?0x536739:wood,x,.19,z,.13,.38,.13);
      const g=new THREE.Group(); g.position.set(x,.38,z); group.add(g);
      const stick=new THREE.Mesh(trunk,mat); stick.position.y=h/2; stick.scale.y=h;
      stick.castShadow=true; g.add(stick);
      if(plant) for(let j=0;j<7;j++) {
        const l=new THREE.Mesh(leaf,foliage);
        l.position.set(Math.cos(j)*.21,h-.18*j,Math.sin(j)*.21);
        l.rotation.set(.18,-j,-1.12); l.scale.set(.12,.68,.085);g.add(l);
      }
      props.push({g,h,plant});
    }
    for(const {type,color,items} of batches.values()) {
      const material=color===light?new THREE.MeshBasicMaterial({color}):new THREE.MeshLambertMaterial({color});
      const mesh=new THREE.InstancedMesh(shapes[type],material,items.length);
      items.forEach((m,i)=>mesh.setMatrixAt(i,m)); mesh.castShadow=type!=='leaf'; mesh.receiveShadow=true;
      group.add(mesh);
    }
    let rain;
    if(name==='village') {
      const lines=[];
      for(let i=0;i<1300;i++) {
        const x=rand()*26-13,y=rand()*12,z=rand()*26-13;
        lines.push(x,y,z,x+.052,y-.31,z);
      }
      rain=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(lines,3)),
        new THREE.LineBasicMaterial({color:0xc0d8ee,transparent:true,opacity:.36,depthWrite:false}));
      group.add(rain);
    }
    return {group,props,rain};
  }
  cut(before,after) {
    if(!before) return;
    let cut;
    const point=new V(),base=new V(),tip=new V();
    for(const p of this.active.props) {
      const q=p.g.position;
      if(p.angle!=null || Math.hypot(q.x-after.base.x,q.z-after.base.z)>1.72) continue;
      for(let j=0;j<=6 && p.angle==null;j++) {
        base.lerpVectors(before.base,after.base,j/6); tip.lerpVectors(before.tip,after.tip,j/6);
        for(let i=1;i<=18;i++) {
          point.lerpVectors(base,tip,i/18);
          if(point.y<.38 || point.y>p.h+.38 || Math.hypot(q.x-point.x,q.z-point.z)>.091) continue;
          p.force+=after.tip.distanceTo(before.tip)*i/18;
          if(p.force>.084) {
            p.angle=0; cut={pos:point.clone(),bamboo:p.plant}; p.g.rotation.order='YXZ';
            p.g.rotation.y=Math.atan2(after.tip.x-before.tip.x,after.tip.z-before.tip.z);
            break;
          }
        }
      }
    }
    return cut;
  }
  tick(dt,t,gust) {
    this.scene.fog.far=this.range*(1-.18*gust);
    this.key.intensity=this.strength*(1-.11*gust);
    for(const p of this.active.props) {
      if(p.angle==null) {
        p.force*=Math.exp(-6*dt);
        if(p.plant) p.g.rotation.z=.045*gust*Math.sin(t*2+p.h)+p.force;
      } else {
        p.angle=Math.min(1.57,p.angle+dt*(.6+3*p.angle));
        p.g.rotation.z=0; p.g.rotation.x=p.angle;
        p.g.position.y=Math.max(.06,.38-.32*p.angle);
      }
    }
    const rain=this.active.rain;
    if(rain) {
      const v=rain.geometry.attributes.position;
      for(let i=0;i<v.count;i+=2) {
        let y=v.getY(i)-dt*11;
        if(y<0)y+=12;
        v.setY(i,y);v.setY(i+1,y-.31);
      }
      v.needsUpdate=true; rain.position.x=gust*.46;
    }
  }
}
