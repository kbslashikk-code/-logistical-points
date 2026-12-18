import { families, makeFunction, findIntersections } from './math.mjs';

const $ = id => document.getElementById(id);
const svg = $('plane');
const catalog = new Map(families.map(f => [f.id, f]));
const palette = ['#1768ba', '#b62f5a', '#11754f', '#905600', '#723ec0', '#007280', '#b94220', '#514a62'];
const maxGraphs = palette.length;
const presets = {
  two: [['quadratic', {}], ['linear', {a:1,b:2}]],
  touch: [['quadratic', {}], ['linear', {a:2,b:-1}]],
  wave: [['sin', {}], ['constant', {c:0.5}]],
  pole: [['reciprocal', {}], ['linear', {a:1,b:0}]]
};
let models = [];
let nextId = 0;
let width = 0, height = 0;
let centerX = 0, centerY = 0, xSpan = 12;
let pending = 0;
let selected = null;
let markers = [];
let drag = null;

const make = (tag, text, attrs = {}) => {
  const el = document.createElement(tag);
  if (text !== null) el.textContent = text;
  Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));
  return el;
};
const ns = (tag, attrs = {}, parent, content) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));
  if (content !== undefined) el.textContent = content;
  if (parent) parent.append(el);
  return el;
};
const fmt = n => new Intl.NumberFormat('ru-RU', {maximumFractionDigits:5,useGrouping:false})
  .format(Math.abs(n) < 0.000005 ? 0 : n).replace('-', '−');
const coord = (x,y) => '(' + fmt(x) + '; ' + fmt(y) + ')';

for (const group of [...new Set(families.map(f=>f.group))]) {
  const options = make('optgroup',null,{label:group});
  families.filter(f=>f.group===group).forEach(f=>options.append(make('option',f.label,{value:f.id})));
  $('family').append(options);
}
$('family').value = 'linear';

function schedule() {
  if (!pending) pending = requestAnimationFrame(() => { pending = 0; draw(); });
}

function syncAdd() {
  $('add').disabled = models.length >= maxGraphs;
  $('addHint').textContent = models.length >= maxGraphs ? 'На одной плоскости помещается до 8 функций.' : '';
}

function addGraph(type, params = {}) {
  const f = catalog.get(type);
  if (!f || models.length >= maxGraphs) return;
  const color = palette.find(c => !models.some(m => m.color === c));
  const m = { id: ++nextId, type, color, visible: true,
    params: Object.fromEntries(f.params.map(p => [p.key, params[p.key] ?? p.value])) };
  models.push(m);
  const card = make('article', null, {class:'graph', 'data-family':f.id});
  card.style.setProperty('--color',color);
  const header = make('div',null,{class:'graph-heading'});
  const checkLabel = make('label',null);
  const check = make('input',null,{type:'checkbox', 'aria-label':'Показывать график ' + m.id});
  check.checked = true;
  checkLabel.append(check, document.createTextNode(m.id + '. ' + f.label));
  const remove = make('button','Удалить',{type:'button','aria-label':'Удалить график ' + m.id});
  header.append(checkLabel,remove);
  const formula = make('p',f.formula,{class:'formula'});
  const fields = make('div',null,{class:'params'});
  const error = make('p','',{class:'error','aria-live':'polite'});
  for (const p of f.params) {
    const field = make('div',null,{class:'param'});
    const fieldId = 'g' + m.id + '-' + p.key;
    const label = make('label',p.label,{for:fieldId});
    const number = make('input',null,{type:'text',id:fieldId, inputmode:'decimal',maxlength:'20',
      'aria-label':p.label + ', график ' + m.id, 'data-param':p.key, autocomplete:'off'});
    const slider = make('input',null,{type:'range',min:p.min,max:p.max,step:p.step,
      'aria-label':'Ползунок ' + p.label + ', график ' + m.id});
    number.value = String(m.params[p.key]).replace('.',',');
    slider.value = m.params[p.key];
    number.addEventListener('input',()=>{
      m.params[p.key] = number.value.replaceAll('−','-');
      const value = Number(m.params[p.key].trim().replace(',','.'));
      if (Number.isFinite(value)) slider.value = value;
      selected = null;
      schedule();
    });
    slider.addEventListener('input',()=>{
      m.params[p.key] = +slider.value;
      number.value = slider.value.replace('.',',');
      selected = null;
      schedule();
    });
    field.append(label,number,slider);
    fields.append(field);
  }
  check.addEventListener('change',()=>{
    m.visible = check.checked;
    card.toggleAttribute('data-hidden',!m.visible);
    selected = null;
    schedule();
  });
  remove.addEventListener('click',()=>{
    models = models.filter(other=>other!==m);
    card.remove();
    selected = null;
    syncAdd();
    $('family').focus();
    schedule();
  });
  m.error = error;
  card.append(header,formula,fields,error);
  $('functions').append(card);
  syncAdd();
  schedule();
}

function loadPreset(name) {
  if (!presets[name]) return;
  models = [];
  $('functions').replaceChildren();
  nextId = 0;
  selected = null;
  resetView();
  presets[name].forEach(([type,p])=>addGraph(type,p));
}
$('add').addEventListener('click',()=>addGraph($('family').value));
$('preset').addEventListener('change',()=>loadPreset($('preset').value));
$('showPoints').addEventListener('change',()=>{selected=null;schedule();});
$('home').addEventListener('click',resetView);

function resetView() {
  centerX = centerY = 0; xSpan = 12 * Math.max(1,width/Math.max(1,height)); selected=null; schedule();
}

function getView() {
  const scale = width/xSpan;
  return {xmin:centerX-xSpan/2,xmax:centerX+xSpan/2,
    ymin:centerY-height/(2*scale),ymax:centerY+height/(2*scale),scale};
}
function zoom(factor,px=width/2,py=height/2) {
  const old = xSpan;
  xSpan = Math.min(1e4,Math.max(1e-4,old*factor));
  centerX += (px-width/2)*(old-xSpan)/width;
  centerY -= (py-height/2)*(old-xSpan)/width;
  selected = null;
  schedule();
}
$('zoomIn').addEventListener('click',()=>zoom(.75));
$('zoomOut').addEventListener('click',()=>zoom(4/3));
svg.addEventListener('wheel',e=>{
  if (!width || !height) return;
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  zoom(Math.exp(Math.min(.27,Math.max(-.27,e.deltaY*.0025))), e.clientX-r.left,e.clientY-r.top);
},{passive:false});
svg.addEventListener('pointerdown', e=>{
  if (e.target.closest('.marker') || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
  drag = {id:e.pointerId,x:e.clientX,y:e.clientY,cx:centerX,cy:centerY,scale:width/xSpan};
  svg.setPointerCapture(e.pointerId);
});
svg.addEventListener('pointermove',e=>{
  if (!drag || drag.id!==e.pointerId) return;
  centerX = drag.cx - (e.clientX-drag.x)/drag.scale;
  centerY = drag.cy + (e.clientY-drag.y)/drag.scale;
  selected = null;
  schedule();
});
for (const event of ['pointerup','pointercancel','lostpointercapture']) svg.addEventListener(event,e=>{
  if (drag?.id === e.pointerId) { drag=null; schedule(); }
});
svg.addEventListener('keydown',e=>{
  if (e.target!==svg) return;
  const sign = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
  if (sign) {
    e.preventDefault(); centerX+=sign[0]*xSpan/12; centerY+=sign[1]*xSpan/12;
    selected=null; schedule();
  } else if (['+','=','-'].includes(e.key)) {
    e.preventDefault(); zoom(e.key==='-'?4/3:.75);
  }
});
new ResizeObserver(([ent])=>{
  const first = !width || !height;
  width=ent.contentRect.width; height=ent.contentRect.height;
  if(first) resetView(); else schedule();
}).observe(svg);

function gridStep(scale) {
  const target=58/scale;
  const base=10**Math.floor(Math.log10(target));
  return ([1,2,5,10].find(a=>a*base>=target) ?? 10)*base;
}
const px = n => Math.round(n*10)/10;
const clamp = (n,l,r) => Math.min(r,Math.max(l,n));

function drawGraph(f, v, sx, sy, parent, color) {
  const bounds = [v.xmin,...f.breaks(v.xmin,v.xmax).filter(x=>x>v.xmin&&x<v.xmax),v.xmax];
  const budget = Math.min(5500,Math.max(320, Math.round(width*1.6),Math.ceil((f.frequency||0)*xSpan*5)));
  if (bounds.length>512 || (f.frequency||0)*xSpan>1500) return false;
  const out=[];
  for (let j=0;j<bounds.length-1;j++) {
    const lo=bounds[j], hi=bounds[j+1];
    if (hi<=lo) continue;
    const divisions=Math.max(2,Math.ceil(budget*(hi-lo)/xSpan));
    let last=null;
    for (let i=0;i<=divisions;i++) {
      let x=i===0?lo:i===divisions?hi:lo+(hi-lo)*i/divisions;
      let y=f.evaluate(x);
      if (!Number.isFinite(y) && (i===0||i===divisions)) {
        const shift=Math.max((hi-lo)*1e-9, Number.EPSILON*Math.max(1,Math.abs(x))*8);
        x+=i===0?shift:-shift;
        if (x>=lo&&x<=hi) y=f.evaluate(x);
      }
      if (!Number.isFinite(y)) { last=null; continue; }
      const xx=sx(x), yy=clamp(sy(y),-3*height,4*height);
      out.push((last===null?'M':'L')+px(xx)+' '+px(yy));
      last=y;
    }
  }
  if (out.length) ns('path',{d:out.join(' '),fill:'none',stroke:color,'stroke-width':2.5,
    'stroke-linecap':'round','stroke-linejoin':'round','pointer-events':'none'},parent);
  return true;
}

function selectMarker(i, focusSvg = false) {
  selected = selected===i ? null : i;
  for (const [k,p] of markers.entries()) {
    const on=k===selected;
    p.button.setAttribute('aria-pressed',String(on));
    p.g.setAttribute('aria-pressed',String(on));
    p.g.querySelector('.dot').setAttribute('r',on?'7':'5');
    p.label.style.display=on?'':'none';
  }
  if (focusSvg && markers[i]) markers[i].g.focus();
}

function draw() {
  if (width<20 || height<20) return;
  svg.setAttribute('viewBox','0 0 '+width+' '+height);
  const v=getView(), {scale}=v;
  const sx=x=>(x-v.xmin)*scale, sy=y=>(v.ymax-y)*scale;
  const content=document.createDocumentFragment();
  const grid=ns('g',{},content);
  const step=gridStep(scale);
  const axisX=sx(0),axisY=sy(0);
  for (let i=Math.ceil(v.xmin/step);i<=Math.floor(v.xmax/step);i++) {
    const x=i*step;
    ns('line',{x1:sx(x),x2:sx(x),y1:0,y2:height,stroke:'#e0ebe3'},grid);
    if(i!==0) ns('text',{x:sx(x),y:clamp(axisY+15,13,height-5),'text-anchor':'middle',fill:'#466057','font-size':11},grid,fmt(x));
  }
  for (let i=Math.ceil(v.ymin/step);i<=Math.floor(v.ymax/step);i++) {
    const y=i*step;
    ns('line',{x1:0,x2:width,y1:sy(y),y2:sy(y),stroke:'#e0ebe3'},grid);
    if(i!==0) ns('text',{x:clamp(axisX-6,32,width-5),y:sy(y)+4,'text-anchor':'end',fill:'#466057','font-size':11},grid,fmt(y));
  }
  if(axisX>=0&&axisX<=width) {
    ns('line',{x1:axisX,x2:axisX,y1:0,y2:height,stroke:'#647f70','stroke-width':1.4},grid);
    ns('text',{x:clamp(axisX+6,3,width-14),y:13,fill:'#2b4a3e','font-size':12},grid,'y');
  }
  if(axisY>=0&&axisY<=height) {
    ns('line',{x1:0,x2:width,y1:axisY,y2:axisY,stroke:'#647f70','stroke-width':1.4},grid);
    ns('text',{x:width-13,y:clamp(axisY-6,13,height-3),fill:'#2b4a3e','font-size':12},grid,'x');
  }
  if(axisX>=0&&axisX<=width&&axisY>=0&&axisY<=height) {
    ns('text',{x:clamp(axisX+6,3,width-14),y:clamp(axisY+14,13,height-5),fill:'#466057','font-size':11},grid,'0');
  }
  const visible=[];
  const plots=ns('g',{},content);
  let tooDense=0;
  for (const model of models) {
    let f;
    try {
      f = makeFunction(model.type,model.params);
      if (model.error.textContent) model.error.textContent='';
    } catch (error) {
      if(model.error.textContent!==error.message) model.error.textContent=error.message;
      continue;
    }
    if (!model.visible) continue;
    if (drawGraph(f,v,sx,sy,plots,model.color)) visible.push({model,f});
    else tooDense++;
  }
  const listing=document.createDocumentFragment();
  markers=[];
  if (!$('showPoints').checked) {
    $('pointStatus').textContent='Подсветка выключена.';
  } else {
    const points=[];
    const overlaps=[];
    let truncated = false;
    for (let i=0;i<visible.length;i++) for(let j=i+1;j<visible.length;j++) {
      const a=visible[i], b=visible[j], pair=a.model.id+' и '+b.model.id;
      const hit=findIntersections(a.f,b.f,v);
      if (hit.coincident) overlaps.push(pair);
      for (const p of hit.points) {
        const tolerance = Math.max(1e-8, xSpan*1e-7);
        const other=points.find(q=>Math.hypot(q.x-p.x,q.y-p.y)<tolerance);
        if(other) other.pairs.add(pair);
        else if(points.length<100) points.push({...p,pairs:new Set([pair])});
        else truncated = true;
      }
    }
    points.sort((a,b)=>a.x-b.x||a.y-b.y);
    const layer=ns('g',{},content);
    for(const [i,p] of points.entries()) {
      const title=coord(p.x,p.y);
      const description='Графики '+[...p.pairs].join('; ');
      const btn=make('button',null,{type:'button',class:'point',title:description,'aria-label':title+' · '+description,'aria-pressed':String(i===selected)});
      btn.append(make('span',title,{class:'point-coordinate'}),make('span',description,{class:'point-pair'}));
      btn.addEventListener('click',()=>selectMarker(i));
      listing.append(btn);
      const g=ns('g',{class:'marker',role:'button',tabindex:'0','aria-label':title+' · '+description,'aria-pressed':String(i===selected)},layer);
      ns('title',{},g,title+' · '+description);
      ns('circle',{cx:sx(p.x),cy:sy(p.y),r:15,fill:'transparent'},g);
      ns('circle',{class:'dot',cx:sx(p.x),cy:sy(p.y),r:i===selected?7:5,fill:'#193e39',stroke:'white','stroke-width':1.6},g);
      const bw=Math.min(190,title.length*7+14);
      const tx=clamp(sx(p.x)+10,2,width-bw-2), ty=clamp(sy(p.y)-29,2,height-24);
      const label=ns('g',{'pointer-events':'none'},g);
      ns('rect',{x:tx,y:ty,width:bw,height:22,rx:5,fill:'#143f37'},label);
      ns('text',{x:tx+bw/2,y:ty+15,'text-anchor':'middle',fill:'white','font-size':12},label,title);
      label.style.display=i===selected?'':'none';
      g.addEventListener('click',()=>selectMarker(i));
      g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectMarker(i);}});
      markers.push({button:btn,g,label});
    }
    const parts=[];
    if(visible.length<2) parts.push('Добавь или включи хотя бы две функции.');
    else if(points.length) parts.push(truncated?'Показаны первые 100 точек. Приблизь нужный участок.':'Найдено точек: '+points.length+'.');
    else if(!overlaps.length) parts.push('В видимой области пересечений не найдено.');
    if(overlaps.length) parts.push('Графики совпадают в общей области определения: '+overlaps.join('; ')+'.');
    if(tooDense) parts.push('Приблизь слишком частые для этого масштаба колебания.');
    const status=parts.join(' ');
    if($('pointStatus').textContent!==status) $('pointStatus').textContent=status;
  }
  svg.replaceChildren(content);
  $('points').replaceChildren(listing);
}

loadPreset('two');
