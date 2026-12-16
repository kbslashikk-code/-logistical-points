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
  return modelOf(o).v.map(v=>add(rotate(v.map((x,i)=>x*o.size*o.stretch[i]),o.rotation),o.position));
}
export function planeThrough(a,b,c){
  const x=sub(b,a),y=sub(c,a),n=cross(x,y);
  if(length(x)*length(y)===0||length(n)<=1e-10*length(x)*length(y))return null;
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

export const dimensions={
  cube:[['a','Ребро',4]],
  box:[['a','Длина',3],['b','Ширина',4],['h','Высота',12]],
  prism3:[['a','Сторона основания',4],['h','Высота',6]],
  prism6:[['a','Сторона основания',4],['h','Высота',6]],
  tetra:[['a','Ребро',4]],
  pyramid:[['a','Сторона основания X',4],['b','Сторона основания Z',4],['h','Высота',6]],
  pyramid3:[['a','Сторона основания',4],['h','Высота',6]],
  frustum:[['a','Сторона нижнего основания',6],['b','Сторона верхнего основания',3],['h','Высота',4]],
  cylinder:[['r','Радиус основания',3],['h','Высота',6]],
  cone:[['r','Радиус основания',3],['h','Высота',6]],
  coneFrustum:[['r','Радиус нижнего основания',4],['s','Радиус верхнего основания',2],['h','Высота',6]],
  sphere:[['r','Радиус',3]]
};
const vals=(model,scale)=>({...model,v:model.v.map(v=>v.map((q,i)=>q*scale[i]))});
export function exactModel(type,d){
  if(!dimensions[type]||dimensions[type].some(([k])=>!Number.isFinite(d[k])||d[k]<=0))throw Error('Размеры должны быть положительными.');
  const {a,b,h,r,s}=d;
  switch(type){
    case 'cube': return vals(models.cube,[a/2,a/2,a/2]);
    case 'box': return vals(models.box,[a/2,h/2,b/2]);
    case 'tetra': return vals(models.tetra,[a/Math.sqrt(8),a/Math.sqrt(8),a/Math.sqrt(8)]);
    case 'prism3': return rings(3,a/Math.sqrt(3),a/Math.sqrt(3),h);
    case 'prism6': return rings(6,a,a,h);
    case 'pyramid':return vals(models.pyramid,[a/2,h/2.1,b/2]);
    case 'pyramid3':return pyramid(3,a/Math.sqrt(3),h);
    case 'frustum': return rings(4,a/Math.sqrt(2),b/Math.sqrt(2),h);
    case 'cylinder':return rings(40,r,r,h,true);
    case 'cone':return pyramid(40,r,h,true);
    case 'coneFrustum':return rings(40,r,s,h,true);
    case 'sphere':return vals(models.sphere,[r,r,r]);
  }
}
export const modelOf=o=>o.model||models[o.type];
export function readPoints(raw,min=3,max=16){
  const rows=raw.trim().split(/\n+/).filter(l=>l.trim()).map(l=>l.trim().split(/[\s;]+/));
  if(rows.length<min||rows.length>max||rows.some(l=>l.length!==3||l.some(s=>!/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s)||Math.abs(Number(s.replace(',','.')))>1e4)))throw Error('Введите '+(min===max?'три строки':'от '+min+' до '+max+' строк')+': по три координаты X Y Z в каждой, через пробел.');
  return rows.map(l=>l.map(s=>Number(s.replace(',','.'))));
}
export function hull(points){
  const v=points.filter((p,i)=>!points.slice(0,i).some(q=>length(sub(p,q))<1e-8));
  if(v.length<4)throw Error('Для тела нужны минимум четыре разные точки, не лежащие в одной плоскости.');
  const ctr=mean(v), scale=Math.max(1,...v.map(p=>length(sub(p,ctr)))), eps=1e-8*scale, keys=new Set(), f=[];
  for(let i=0;i<v.length-2;i++)for(let j=i+1;j<v.length-1;j++)for(let k=j+1;k<v.length;k++){
    const u=sub(v[j],v[i]), n=cross(u,sub(v[k],v[i]));
    if(length(n)<=eps*eps)continue;
    const N=unit(n),d=v.map(p=>dot(N,sub(p,v[i])));
    if(d.some(x=>x>eps)&&d.some(x=>x< -eps)||d.every(x=>Math.abs(x)<=eps))continue;
    const ids=d.map((x,s)=>Math.abs(x)<=eps?s:-1).filter(x=>x>=0), key=ids.join(',');
    if(keys.has(key))continue;keys.add(key);
    const x=unit(u),y=cross(N,x),pts=ids.map(id=>({id,x:dot(sub(v[id],v[i]),x),y:dot(sub(v[id],v[i]),y)})).sort((a,b)=>a.x-b.x||a.y-b.y);
    const cc=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const make=arr=>{const out=[];for(const p of arr){while(out.length>1&&cc(out.at(-2),out.at(-1),p)<=eps*eps)out.pop();out.push(p);}return out.slice(0,-1);};
    const face=[...make(pts),...make([...pts].reverse())].map(q=>q.id);
    if(face.length>=3)f.push(face);
  }
  if(f.length<4)throw Error('Точки лежат в одной плоскости. Для плоскости используйте отдельную панель ниже.');
  const used=[...new Set(f.flat())].sort((a,b)=>a-b), origin=mean(used.map(i=>v[i]));
  const m=mesh(used.map(i=>sub(v[i],origin)),f.map(face=>face.map(i=>used.indexOf(i))));
  if(m.e.some(e=>e.faces.length!==2))throw Error('Не удалось однозначно определить грани; проверьте координаты точек.');
  return {model:m,origin};
}
export function angleAt(a,b,c){
  const u=sub(a,b),v=sub(c,b);
  if(length(u)<1e-9||length(v)<1e-9)return null;
  return Math.acos(Math.max(-1,Math.min(1,dot(unit(u),unit(v)))))*180/Math.PI;
}
export function relations(type,d){
  if(!d)return [];
  const {a,b,h,r}=d;
  const same=(x,y)=>Math.abs(x-y)<=1e-9*Math.max(1,x,y);
  const ball=(label,r)=>({label,type:'sphere',params:{r}});
  const cube=(label,a)=>({label,type:'cube',params:{a}});
  if(type==='cube')return [ball('Вписать шар',a/2),ball('Описать шар',a*Math.sqrt(3)/2)];
  if(type==='box')return [
    ball(same(a,b)&&same(a,h)?'Вписать шар':'Поместить наибольший шар внутрь',Math.min(a,b,h)/2),
    ball('Описать шар',Math.hypot(a,b,h)/2)
  ];
  if(type==='sphere')return [cube('Вписать куб',2*r/Math.sqrt(3)),cube('Описать куб',2*r),{label:'Описать цилиндр',type:'cylinder',params:{r,h:2*r}}];
  if(type==='cylinder')return [
    ball(same(h,2*r)?'Вписать шар':'Поместить наибольший шар внутрь',Math.min(r,h/2)),
    ball('Описать шар',Math.hypot(r,h/2))
  ];
  if(type==='tetra')return [ball('Вписать шар',a*Math.sqrt(6)/12),ball('Описать шар',a*Math.sqrt(6)/4)];
  return [];
}
