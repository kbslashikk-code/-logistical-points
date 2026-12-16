import test from 'node:test';
import assert from 'node:assert/strict';
import {models,names,geometry,planeThrough,section,length,sub,dot} from '../geometry/math.mjs';

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} != ${y}`);
const axes=[0,1,2];
test('all supported solids are closed meshes',()=>{
  assert.equal(Object.keys(names).length,12);
  for(const [name,m] of Object.entries(models)){
    assert.ok(m.v.length>3,name);
    assert.ok(m.e.every(e=>e.faces.length===2),name);
    assert.ok(m.edges.length>0,name);
  }
});
test('cube horizontal and diagonal sections',()=>{
  const m=models.cube, a=section(m.v,m.e,{normal:[0,1,0],offset:0});
  assert.equal(a.length,4);a.forEach((v,i)=>{near(v[1],0);near(length(sub(v,a[(i+1)%4])),2);});
  const p=planeThrough([1,0,0],[0,1,0],[0,0,1]), b=section(m.v,m.e,p);
  assert.equal(b.length,3);b.forEach(v=>near(dot(p.normal,v),p.offset));
  assert.equal(planeThrough([0,0,0],[1,1,1],[2,2,2]),null);
  assert.equal(section(m.v,m.e,{normal:[0,1,0],offset:2}).length,0);
});
test('cylinder section is centred and a 0.76-radius ball fits inside the cube',()=>{
  const c=models.cylinder,p=section(c.v,c.e,{normal:[0,1,0],offset:0});
  assert.equal(p.length,40);p.forEach(v=>near(length(v),1));
  const b=geometry({type:'sphere',size:.76,position:[0,0,0],rotation:[0,0,0],stretch:[1,1,1]});
  assert.ok(b.every(v=>axes.every(i=>Math.abs(v[i])<1)));
});
test('translation and rotation preserve distances when stretch is uniform',()=>{
  const m=models.tetra,g=geometry({type:'tetra',size:.5,position:[1,2,3],rotation:[.3,.6,-.5],stretch:[1,1,1]});
  near(length(sub(g[0],g[1])),length(sub(m.v[0],m.v[1]))/2);
});

import {exactModel,dimensions,hull,readPoints,angleAt,relations} from '../geometry/math.mjs';

test('parameterized models use the specified dimensions and stay closed',()=>{
  for(const [name,fields] of Object.entries(dimensions)){
    const mm=exactModel(name,Object.fromEntries(fields.map(([k,_,v])=>[k,v])));
    assert.ok(mm.e.every(e=>e.faces.length===2),name);
  }
  const b=exactModel('box',{a:3,b:4,h:12}).v;
  near(length(sub(b[1],b[3])),5);
  near(length(sub(b[3],b[7])),12);
  near(length(sub(b[1],b[7])),13);
  near(angleAt(b[1],b[3],b[7]),90);
  const c=exactModel('cylinder',{r:2.5,h:9}).v;
  near(Math.max(...c.map(p=>p[1]))-Math.min(...c.map(p=>p[1])),9);
  c.forEach(p=>near(Math.hypot(p[0],p[2]),2.5));
  assert.throws(()=>exactModel('cube',{a:-1}));
});
test('convex hull removes interior points, rejects coplanar points, and accepts comma decimals',()=>{
  const pts=readPoints('0 0 0\n4 0 0\n4 0 4\n0 0 4\n2 5,5 2\n2 1 2',4,16);
  const {model,origin}=hull(pts);
  assert.equal(model.v.length,5);
  assert.equal(model.f.length,5);
  assert.equal(model.e.length,8);
  assert.ok(origin[1]>0);
  assert.throws(()=>hull([[0,0,0],[1,0,0],[1,0,1],[0,0,1]]));
  assert.throws(()=>readPoints('0 0 0\n1 2 q\n1 1 1',3,3));
});
test('fitted bodies use exact tangent/circumscribed dimensions',()=>{
  const [inside,outside]=relations('cube',{a:6});
  near(inside.params.r,3);near(outside.params.r,3*Math.sqrt(3));
  const [ins,outer,cyl]=relations('sphere',{r:3});
  near(ins.params.a,2*Math.sqrt(3));near(outer.params.a,6);
  near(cyl.params.r,3);near(cyl.params.h,6);
  const [limited]=relations('cylinder',{r:4,h:3});
  near(limited.params.r,1.5);
  assert.notEqual(limited.label,'Вписать шар');
});
