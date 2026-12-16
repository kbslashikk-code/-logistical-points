import {add,sub,mul,dot,cross,length,unit,mix,mean,names,curved,models,rotate,geometry,planeThrough,section} from './math.mjs';

const $=id=>document.getElementById(id);
const svg=$('stage'), flat=$('flat');
const palette=['#155f46','#3458a8','#8e246e','#88541c','#126068','#6e43a0','#a13f31'];
const highlight='#b84f14', cutColor='#904915';
const deg=Math.PI/180, clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const value=(id)=>Number($(id).value);
const char=i=>String.fromCharCode(65+i);
let serial=0, objects=[], selected=null, viewMode='orbit', edgeHit=[], objectHit=[];
let yaw=-.62,pitch=.43,zoom=1,center=[0,0,0],extent=2.2;
let renderId=0;
const points=new Map(), option=(v,t)=>new Option(t,v);
const active=()=>objects.find(x=>x.id===selected);
const tell=t=>{$('notice').textContent=t;};
const make=(type,props={})=>({...{
  id:++serial,type,title:names[type]+' '+serial,color:palette[(serial-1)%palette.length], size:1, position:[0,0,0],rotation:[0,0,0],
  stretch:type==='box'?[1.3,.73,.85]:[1,1,1],faces:true,labels:true,marked:new Set(),segments:[],cut:{mode:'off',offset:50,points:[]}
},...props});

function schedule(){if(!renderId)renderId=requestAnimationFrame(()=>{renderId=0;render();});}
function fit(){
  const pts=objects.flatMap(geometry);
  if(!pts.length){center=[0,0,0];extent=2.2;zoom=1;schedule();return;}
  center=[0,1,2].map(i=>(Math.min(...pts.map(p=>p[i]))+Math.max(...pts.map(p=>p[i])))/2);
  extent=Math.max(1,...pts.map(p=>length(sub(p,center))));
  zoom=1;schedule();
}
function select(o){selected=o?.id??null; sync(); schedule();}
function options(el,items,previous){
  el.replaceChildren(...items.map(([v,t])=>option(v,t)));
  if([...el.options].some(o=>o.value===String(previous)))el.value=previous;
}
function edgeName(o,e,i){return curved.has(o.type)?'Линия '+(i+1):char(e.a)+char(e.b);}
function sync(){
  const o=active();
  $('objects').replaceChildren(...objects.map(obj=>{
    const b=document.createElement('button');b.type='button';b.textContent=obj.title;b.style.borderColor=obj.color;
    b.setAttribute('aria-pressed',String(obj===o));b.onclick=()=>select(obj);return b;
  }));
  $('objectControls').hidden=!o;$('segmentTools').hidden=!o||curved.has(o.type);
  for(const id of ['edgeList','chooseEdge','focus','clearEdges','cutMode','cutOffset','addPoint','clearPoints'])$(id).disabled=!o;
  $('empty').hidden=objects.length>0;
  if(o){
    $('size').value=o.size;$('sizeVal').value=fmt(o.size);
    $('solid').checked=o.faces;$('labels').checked=o.labels;$('labels').disabled=curved.has(o.type);
    $('cutMode').value=o.cut.mode;$('cutOffset').value=o.cut.offset;
    const prev=$('edgeList').dataset.owner===String(o.id)?$('edgeList').value:null;
    options($('edgeList'),models[o.type].edges.map((e,i)=>[i,edgeName(o,e,i)]),prev);
    $('edgeList').dataset.owner=o.id;
    options($('from'),models[o.type].v.slice(0,26).map((_,i)=>[i,char(i)]),0);
    options($('to'),models[o.type].v.slice(0,26).map((_,i)=>[i,char(i)]), Math.min(2,models[o.type].v.length-1));
    document.querySelectorAll('#transform input').forEach(el=>{
      const key=el.dataset.prop, i=Number(el.dataset.axis);
      el.value=Number((o[key][i]/(key==='rotation'?deg:1)).toFixed(2));
    });
    updateSegments(o);
  }else{
    $('edgeList').replaceChildren();$('cutMode').value='off';
  }
  updateCutUI();
}
function fmt(v){return new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(v);}
function updateSegments(o){
  $('edgesList').textContent=o.segments.length?'Отрезки: '+o.segments.map(([a,b])=>char(a)+char(b)).join(', ')+'. Нажмите «Сбросить», чтобы удалить их.':'Например, проведите диагональ между вершинами.';
}
function updateCutUI(){
  const o=active(),mode=o?.cut.mode??'off';
  $('cutOffsetFields').hidden=!['x','y','z'].includes(mode);
  $('cutPoints').hidden=mode!=='three';
  $('addPoint').disabled=!o||o.cut.points.length>=3;
  $('cutValue').value=(o?.cut.offset??50)+'%';
  $('pointValue').value=$('pointPos').value+'%';
}
function setMode(m){
  viewMode=m;
  $('modeOrbit').setAttribute('aria-pressed',String(m==='orbit'));
  $('modeEdge').setAttribute('aria-pressed',String(m==='edge'));
  svg.parentElement.classList.toggle('select-mode',m==='edge');
  $('stageHint').textContent=m==='edge'?'Коснитесь линии выбранной фигуры, чтобы выделить её. Для вращения перетащите сцену.':'Перетаскивайте мышью или пальцем, чтобы вращать. Для масштаба используйте + и − или жест двумя пальцами.';
}
function mark(o,i){
  if(!o || !models[o.type].edges[i])return;
  $('edgeList').value=i;
  if(o.marked.has(i))o.marked.delete(i);else o.marked.add(i);
  if(o.marked.size)$('focus').checked=true;
  tell(o.marked.has(i)?'Выделено: '+edgeName(o,models[o.type].edges[i],i):'Выделение снято');
  schedule();
}

function camera(p){return rotate(rotate(sub(p,center),[0,yaw,0]),[pitch,0,0]);}
function project(p){const k=202*zoom/extent;return [320+p[0]*k,235-p[1]*k,p[2]];}
const pairXY=p=>p[0].toFixed(2)+','+p[1].toFixed(2);
const poly=(ps,attr)=>'<polygon points="'+ps.map(pairXY).join(' ')+'" '+attr+'/>';
const line=(a,b,attr)=>'<line x1="'+a[0].toFixed(2)+'" y1="'+a[1].toFixed(2)+'" x2="'+b[0].toFixed(2)+'" y2="'+b[1].toFixed(2)+'" '+attr+'/>';
const circle=(p,r,attr)=>'<circle cx="'+p[0].toFixed(2)+'" cy="'+p[1].toFixed(2)+'" r="'+r+'" '+attr+'/>';
const txt=(p,t,attr)=>'<text x="'+p[0].toFixed(2)+'" y="'+p[1].toFixed(2)+'" '+attr+'>'+t+'</text>';
const depth=ps=>ps.reduce((s,p)=>s+p[2],0)/ps.length;

function getCut(o, world){
  const cut=o.cut, axis=['x','y','z'].indexOf(cut.mode), model=models[o.type];
  const anchors=cut.points.map(({edge,t})=>{
    const {a,b}=model.edges[edge];return mix(world[a],world[b],t);
  });
  let plane=null;
  if(cut.mode==='three'&&anchors.length===3)plane=planeThrough(...anchors);
  if(axis>=0){
    const coords=world.map(p=>p[axis]), min=Math.min(...coords),max=Math.max(...coords);
    plane={normal:[0,1,2].map(i=>Number(i===axis)),offset:min+(max-min)*cut.offset/100};
  }
  return {plane,anchors,outline:plane?section(world,model.e,plane):[]};
}
function renderFlat(outline,normal){
  flat.toggleAttribute('hidden',outline.length<3);
  if(flat.hasAttribute('hidden')){flat.innerHTML='';return;}
  const c=mean(outline), x=unit(sub(outline[0],c)), y=cross(normal,x);
  let p=outline.map(v=>[dot(sub(v,c),x),dot(sub(v,c),y)]), scale=49/Math.max(...p.map(v=>Math.hypot(...v)),.01);
  p=p.map(([x,y])=>[120+x*scale,70-y*scale]);
  flat.innerHTML=poly(p,'fill="#f0c686" fill-opacity=".72" stroke="'+cutColor+'" stroke-width="2.4"')+txt([8,15],'В плоскости сечения','fill="#634520" font-size="12"');
}
function render(){
  const o=active(), diluted=$('focus').checked, body=[],back=[],front=[],accent=[];
  edgeHit=[];objectHit=[];
  let cutInfo=null;
  for(const obj of objects){
    const model=models[obj.type], world=geometry(obj), cam=world.map(camera), screen=cam.map(project), isActive=obj===o;
    const emphasize=isActive&&(obj.marked.size||obj.segments.length||obj.cut.mode!=='off');
    const dim=diluted&&(!isActive||emphasize);
    const visibility=model.f.map(face=>cross(sub(cam[face[1]],cam[face[0]]),sub(cam[face[2]],cam[face[0]]))[2]>1e-8);
    if(obj.faces){
      model.f.forEach((face,j)=>{
        if(!visibility[j])return;
        const ps=face.map(i=>screen[i]);
        body.push([depth(ps),poly(ps,'fill="'+obj.color+'" fill-opacity="'+(dim?.035:curved.has(obj.type)?.12:.11)+'"')]);
        objectHit.push({obj,p:ps,d:depth(ps)});
      });
    }else{
      model.f.forEach((face,j)=>{if(visibility[j]){const ps=face.map(i=>screen[i]);objectHit.push({obj,p:ps,d:depth(ps)});}});
    }
    model.edges.forEach(({a,b,faces},i)=>{
      const p=screen[a],q=screen[b],vis=faces.some(j=>visibility[j]),mark=isActive&&obj.marked.has(i);
      if(isActive)edgeHit.push({p,q,i,vis});
      const style='stroke="'+(mark?highlight:obj.color)+'" stroke-width="'+(mark?4:dim?1.35:isActive?2.45:2.1)+'" stroke-opacity="'+(mark?1:dim?.24:vis?.95:.53)+'" stroke-linecap="round"'+(vis||mark?'':' stroke-dasharray="6 5"');
      (mark?accent:vis?front:back).push([depth([p,q]),line(p,q,style)]);
    });
    obj.segments.forEach(([a,b])=>{const p=screen[a],q=screen[b];accent.push([depth([p,q]),line(p,q,'stroke="'+highlight+'" stroke-width="'+(isActive?3.3:2)+'" stroke-opacity="'+(isActive?.93:diluted?.2:.7)+'" stroke-dasharray="7 3"')]);});
    if(isActive&&obj.labels&&!curved.has(obj.type)){
      const c=project(camera(mean(world)));
      screen.forEach((p,i)=>{
        const dv=[p[0]-c[0],p[1]-c[1],0], d=mul(unit(dv),13), label=add(p,d);
        accent.push([p[2],circle(p,2.4,'fill="'+obj.color+'" opacity="'+(dim?.46:1)+'"')+txt([label[0],label[1]+4],char(i),'fill="#173a2d" font-weight="700" font-size="14" paint-order="stroke" stroke="#f7fcf8" stroke-width="3" text-anchor="middle" opacity="'+(dim?.48:1)+'"')]);
      });
    }
    if(isActive&&obj.cut.mode!=='off')cutInfo=getCut(obj,world);
  }
  const layer=a=>a.sort((x,y)=>x[0]-y[0]).map(x=>x[1]).join('');
  let cutSvg='';
  if(cutInfo){
    const drawn=cutInfo.outline.map(p=>project(camera(p)));
    if(drawn.length>=3)cutSvg+=poly(drawn,'fill="#eab462" fill-opacity=".47" stroke="'+cutColor+'" stroke-width="3.1" stroke-linejoin="round"');
    cutInfo.anchors.map(p=>project(camera(p))).forEach((p,i)=>{cutSvg+=circle(p,5,'fill="#e8a747" stroke="#703d12" stroke-width="2"')+txt([p[0]+7,p[1]-7],['P','Q','R'][i],'fill="#683c14" font-weight="800" font-size="16" paint-order="stroke" stroke="white" stroke-width="3"');});
    const note=cutInfo.outline.length>2?curved.has(o.type)?'Сечение построено. Кривая показана приближённо.':'Сечение построено. Внизу — вид в его плоскости.':o.cut.mode==='three'&&cutInfo.anchors.length<3?'Точек: '+cutInfo.anchors.length+' из 3.':cutInfo.plane?'На этом уровне нет сечения с площадью.':'Три точки лежат на одной прямой или совпадают.';
    if($('cutStatus').textContent!==note)$('cutStatus').textContent=note;
    renderFlat(cutInfo.outline,cutInfo.plane?.normal);
  }else{
    if($('cutStatus').textContent)$('cutStatus').textContent='';
    flat.setAttribute('hidden','');
  }
  svg.innerHTML=layer(back)+layer(body)+layer(front)+cutSvg+layer(accent);
  $('stageTag').textContent=o?o.title+' · '+Math.round(zoom*100)+'%':'Свободная сцена';
}
function pos(e){
  const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
  const old=svg.getScreenCTM();if(!old)return [0,0];
  const a=p.matrixTransform(old.inverse());return [a.x,a.y];
}
function distance(s,a,b){
  const x=b[0]-a[0],y=b[1]-a[1],t=clamp(((s[0]-a[0])*x+(s[1]-a[1])*y)/(x*x+y*y||1),0,1);
  return Math.hypot(s[0]-a[0]-t*x,s[1]-a[1]-t*y);
}
function inside(p,ps){
  let ans=false;for(let i=0,j=ps.length-1;i<ps.length;j=i++){const [x,y]=ps[i],[a,b]=ps[j];if((y>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-y)/(b-y)+x)ans=!ans;}return ans;
}
function tap(e){
  const s=pos(e), o=active();
  if(viewMode==='edge'&&o){
    const threshold=svg.getBoundingClientRect().width<500?19:12, ranked=edgeHit.map(h=>({...h,d:distance(s,h.p,h.q)})).filter(h=>h.d<=threshold).sort((a,b)=>(a.d+(a.vis?0:3))-(b.d+(b.vis?0:3)));
    if(ranked.length){mark(o,ranked[0].i);return;}
  }
  const hit=objectHit.filter(h=>inside(s,h.p)).sort((a,b)=>b.d-a.d)[0];if(hit&&hit.obj!==o)select(hit.obj);
}
let moved=false,start=null;
svg.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  svg.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);
  if(points.size===1){start=[e.clientX,e.clientY];moved=false;}else moved=true;
});
svg.addEventListener('pointermove',e=>{
  const last=points.get(e.pointerId);if(!last)return;
  const next=[e.clientX,e.clientY];const other=[...points.entries()].find(([id])=>id!==e.pointerId)?.[1];
  points.set(e.pointerId,next);
  if(other){const a=Math.hypot(...sub(last,other)),b=Math.hypot(...sub(next,other));if(a>5&&b>5) zoom=clamp(zoom*b/a,.28,4);schedule();return;}
  if(!start||(!moved&&Math.hypot(...sub(next,start))<4))return;
  moved=true;yaw+=(next[0]-last[0])*.009;pitch=clamp(pitch+(next[1]-last[1])*.009,-Math.PI/2,Math.PI/2);schedule();
});
svg.addEventListener('pointerup',e=>{if(points.has(e.pointerId)&&!moved&&points.size===1)tap(e);points.delete(e.pointerId);if(!points.size)start=null;});
for(const event of ['pointercancel','lostpointercapture'])svg.addEventListener(event,e=>{if(points.delete(e.pointerId)&&!points.size)start=null;});
function scale(n){zoom=clamp(zoom*n,.28,4);schedule();}
svg.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();scale(Math.exp(-e.deltaY*.003));},{passive:false});
svg.addEventListener('keydown',e=>{switch(e.key){case 'ArrowLeft':yaw-=.12;break;case 'ArrowRight':yaw+=.12;break;case 'ArrowUp':pitch=clamp(pitch-.12,-Math.PI/2,Math.PI/2);break;case 'ArrowDown':pitch=clamp(pitch+.12,-Math.PI/2,Math.PI/2);break;case '+':case '=':scale(1.16);break;case '-':scale(.86);break;default:return;}e.preventDefault();schedule();});

options($('shapeChoice'),Object.entries(names),'cube');
for(const [prop,title,lo,hi,step] of [['position','Смещение',-10,10,.1],['stretch','Размер по осям',.15,3,.05],['rotation','Поворот, °',-180,180,5]]){
  const desc=document.createElement('p');desc.className='transform-title';desc.textContent=title;
  const row=document.createElement('div');row.className='transform-row';
  ['X','Y','Z'].forEach((axis,i)=>{
    const label=document.createElement('label'), input=document.createElement('input');
    label.textContent=axis;input.type='number';input.min=lo;input.max=hi;input.step=step;input.dataset.prop=prop;input.dataset.axis=i;
    input.setAttribute('aria-label',title+' '+axis);
    input.addEventListener('change',()=>{const o=active();if(!o||!Number.isFinite(input.valueAsNumber))return;input.value=clamp(input.valueAsNumber,lo,hi);o[prop][i]=Number(input.value)*(prop==='rotation'?deg:1);schedule();});
    label.append(input);row.append(label);
  });
  $('transform').append(desc,row);
}
$('addForm').addEventListener('submit',e=>{
  e.preventDefault();if(objects.length>=12){tell('На сцене может быть до 12 фигур.');return;}
  const o=make($('shapeChoice').value,objects.length?{size:.6}:{});objects.push(o);select(o);fit();tell('Добавлено: '+o.title);
});
$('size').oninput=()=>{const o=active();if(o){o.size=value('size');$('sizeVal').value=fmt(o.size);schedule();}};
$('solid').onchange=()=>{if(active()){active().faces=$('solid').checked;schedule();}};
$('labels').onchange=()=>{if(active()){active().labels=$('labels').checked;schedule();}};
$('duplicate').onclick=()=>{
  const o=active();if(!o)return;if(objects.length>=12){tell('На сцене может быть до 12 фигур.');return;}
  const copy=make(o.type,{position:add(o.position,[.5,0,.5]),stretch:[...o.stretch],size:o.size,rotation:[...o.rotation],faces:o.faces,labels:o.labels});objects.push(copy);select(copy);fit();
};
$('remove').onclick=()=>{const i=objects.findIndex(o=>o.id===selected);if(i<0)return;objects.splice(i,1);select(objects[Math.min(i,objects.length-1)]);fit();};
$('fit').onclick=fit;$('minus').onclick=()=>scale(1/1.2);$('plus').onclick=()=>scale(1.2);
$('modeOrbit').onclick=()=>setMode('orbit');$('modeEdge').onclick=()=>setMode('edge');
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{[yaw,pitch]=({iso:[-.62,.43],front:[0,0],top:[0,Math.PI/2],side:[Math.PI/2,0]})[b.dataset.view];schedule();});
$('chooseEdge').onclick=()=>mark(active(),value('edgeList'));$('focus').onchange=schedule;
$('clearEdges').onclick=()=>{const o=active();if(o){o.marked.clear();o.segments=[];$('focus').checked=false;updateSegments(o);schedule();}};
$('addSegment').onclick=()=>{
  const o=active(), a=value('from'),b=value('to');if(!o||curved.has(o.type)||a===b){tell('Выберите две разные вершины.');return;}
  if(!o.segments.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a)))o.segments.push([a,b]);
  $('focus').checked=true;updateSegments(o);schedule();
};
$('cutMode').onchange=()=>{const o=active();if(o){o.cut.mode=$('cutMode').value;updateCutUI();schedule();}};
$('cutOffset').oninput=()=>{const o=active();if(o){o.cut.offset=value('cutOffset');updateCutUI();schedule();}};
$('pointPos').oninput=updateCutUI;
$('addPoint').onclick=()=>{
  const o=active(), edge=value('edgeList'), t=value('pointPos')/100;
  if(!o||o.cut.points.length>=3||!models[o.type].edges[edge])return;
  const {a,b}=models[o.type].edges[edge], v=models[o.type].v,p=mix(v[a],v[b],t);
  if(o.cut.points.some(q=>{const e=models[o.type].edges[q.edge];return length(sub(p,mix(v[e.a],v[e.b],q.t)))<1e-7;})){tell('Эта точка уже выбрана.');return;}
  o.cut.points.push({edge,t});updateCutUI();schedule();
};
$('clearPoints').onclick=()=>{const o=active();if(o){o.cut.points=[];updateCutUI();schedule();}};
function preset(v){
  objects=[];$('focus').checked=false;setMode('orbit');yaw=-.62;pitch=.43;
  if(v==='start'){objects=[make('cube')];select(objects[0]);}
  if(v==='nested'){objects=[make('cube'),make('sphere',{size:.76})];select(objects[1]);}
  if(v==='section'){
    const o=make('cube'), es=models.cube.edges;
    const find=(a,b)=>es.findIndex(e=>e.a===a&&e.b===b);
    o.cut={mode:'three',offset:50,points:[{edge:find(0,4),t:.35},{edge:find(1,5),t:.68},{edge:find(2,6),t:.56}]};
    objects=[o];select(o);$('focus').checked=true;
  }
  if(v==='cylinder'){const o=make('cylinder');o.cut.mode='x';objects=[o];select(o);}
  if(v==='empty')select(null);
  fit();
}
$('preset').onchange=()=>{if($('preset').value){preset($('preset').value);$('preset').value='';}};
preset('start');
