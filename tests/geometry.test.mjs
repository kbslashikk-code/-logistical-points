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
