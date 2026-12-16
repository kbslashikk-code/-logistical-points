export const add=(a,b)=>a.map((v,i)=>v+b[i]);
export const sub=(a,b)=>a.map((v,i)=>v-b[i]);
export const mul=(a,s)=>a.map(v=>v*s);
export const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const length=a=>Math.hypot(...a);
export const unit=a=>mul(a,1/(length(a)||1));
export const mix=(a,b,t)=>add(a,mul(sub(b,a),t));
export const mean=pts=>mul(pts.reduce(add,[0,0,0]),1/pts.length);
export const names={cube:'Куб',box:'Прямоугольный параллелепипед',prism3:'Треугольная призма',prism6:'Шестиугольная призма',tetra:'Тетраэдр',pyramid:'Четырёхугольная пирамида',pyramid3:'Треугольная пирамида',frustum:'Усечённая пирамида',cylinder:'Цилиндр',cone:'Конус',coneFrustum:'Усечённый конус',sphere:'Шар'};
export const curved=new Set(['cylinder','cone','coneFrustum','sphere']);
const seq=n=>Array.from({length:n},(_,i)=>i);
const ring=(n,r,h)=>seq(n).map(i=>[r*Math.cos(2*Math.PI*i/n+Math.PI/4),h,r*Math.sin(2*Math.PI*i/n+Math.PI/4)]);
const key=(a,b)=>a<b?a+':'+b:b+':'+a;
function mesh(v,f,lines) {
  const ctr=mean(v), edges=new Map();
  f=f.map(face=>dot(cross(sub(v[face[1]],v[face[0]]),sub(v[face[2]],v[face[0]])),sub(mean(face.map(i=>v[i])),ctr))<0?[...face].reverse():face);
  f.forEach((face,j)=>face.forEach((a,i)=>{const b=face[(i+1)%face.length], k=key(a,b);if(!edges.has(k))edges.set(k,{a:Math.min(a,b),b:Math.max(a,b),faces:[]});edges.get(k).faces.push(j);}));
  const visible=lines&&new Set(lines.map(([a,b])=>key(a,b)));
  const e=[...edges.values()];
  return {v,f,e,edges:visible?e.filter(x=>visible.has(key(x.a,x.b))):e};
}
function rings(n,lo,hi,h,round=false){
  const v=[...ring(n,lo,-h/2),...ring(n,hi,h/2)], f=[seq(n),seq(n).map(i=>i+n)], lines=[];
  for(const i of seq(n)){const j=(i+1)%n;f.push([i,j,j+n,i+n]);lines.push([i,j],[i+n,j+n]);if(i%(n/4)===0)lines.push([i,i+n]);}
  return mesh(v,f,round?lines:null);
}
function pyramid(n,r,h,round=false){
  const v=[...ring(n,r,-h/2),[0,h/2,0]], f=[seq(n)], lines=[];
  for(const i of seq(n)){const j=(i+1)%n;f.push([i,j,n]);lines.push([i,j]);if(i%(n/4)===0)lines.push([i,n]);}
  return mesh(v,f,round?lines:null);
}
function sphere(){
  const n=32,bands=16,v=[[0,-1,0]],f=[],lines=[];
  for(let j=1;j<bands;j++){const a=j*Math.PI/bands;v.push(...ring(n,Math.sin(a),-Math.cos(a)));}
  const top=v.push([0,1,0])-1, at=(j,i)=>1+(j-1)*n+i%n;
  for(let i=0;i<n;i++){
    f.push([0,at(1,i),at(1,i+1)],[top,at(bands-1,i+1),at(bands-1,i)]);
    lines.push([at(bands/2,i),at(bands/2,i+1)]);
    for(let j=1;j<bands-1;j++){
      f.push([at(j,i),at(j,i+1),at(j+1,i+1),at(j+1,i)]);
      if(i%(n/4)===0)lines.push([at(j,i),at(j+1,i)]);
    }
    if(i%(n/4)===0)lines.push([0,at(1,i)],[top,at(bands-1,i)]);
  }
  return mesh(v,f,lines);
}
export const models={
  cube:rings(4,Math.SQRT2,Math.SQRT2,2),box:rings(4,Math.SQRT2,Math.SQRT2,2),
  prism3:rings(3,1.18,1.18,2),prism6:rings(6,1.16,1.16,2),
  tetra:mesh([[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]],[[0,1,2],[0,2,3],[0,3,1],[1,3,2]]),
  pyramid:pyramid(4,Math.SQRT2,2.1),pyramid3:pyramid(3,1.21,2.1),frustum:rings(4,Math.SQRT2,.76,2),
  cylinder:rings(40,1,1,2,true),cone:pyramid(40,1,2,true),coneFrustum:rings(40,1,.46,2,true),sphere:sphere()
};
export function rotate(v,[x,y,z]){
  const [a,b,c]=v, sx=Math.sin(x),cx=Math.cos(x),sy=Math.sin(y),cy=Math.cos(y),sz=Math.sin(z),cz=Math.cos(z);
  const p=a,q=b*cx-c*sx,r=b*sx+c*cx;
  const j=p*cy+r*sy,k=q,l=-p*sy+r*cy;
  return [j*cz-k*sz,j*sz+k*cz,l];
}
export function geometry(o){
  return models[o.type].v.map(v=>add(rotate(v.map((x,i)=>x*o.size*o.stretch[i]),o.rotation),o.position));
}
export function planeThrough(a,b,c){
  const n=cross(sub(b,a),sub(c,a));
  if(length(n)<1e-8)return null;
  const normal=unit(n);
  return {normal,offset:dot(normal,a)};
}
export function section(vertices,edges,{normal,offset}){
  const points=[], eps=1e-7;
  const remember=p=>{if(!points.some(q=>length(sub(p,q))<eps))points.push(p);};
  for(const {a,b} of edges){
    const p=vertices[a],q=vertices[b],dp=dot(normal,p)-offset,dq=dot(normal,q)-offset;
    if(Math.abs(dp)<=eps)remember(p);
    if(Math.abs(dq)<=eps)remember(q);
    if((dp < -eps && dq > eps) || (dp > eps && dq < -eps))remember(mix(p,q,dp/(dp-dq)));
  }
  if(points.length<3)return [];
  const center=mean(points), x=unit(sub(points[0],center)), y=cross(normal,x);
  points.sort((a,b)=>Math.atan2(dot(sub(a,center),y),dot(sub(a,center),x))-Math.atan2(dot(sub(b,center),y),dot(sub(b,center),x)));
  return points;
}
