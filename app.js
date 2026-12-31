'use strict';
{
const $=id=>document.getElementById(id);
const nf=(v,d=0)=>v.toLocaleString('de-DE',{minimumFractionDigits:d,maximumFractionDigits:d});
const eur=v=>v.toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=s=>{const v=parseFloat(String(s).trim().replace(/\s/g,'').replace(/\.(?=\d{3}(\D|$))/g,'').replace(',','.'));return isFinite(v)?v:null};
const day0=s=>Date.parse(s+'T00:00:00Z');
const T=s=>day0(s)+864e5-1; // a reading counts until the end of its day
const y0=Y=>Date.UTC(Y,0,1),yl=Y=>Date.UTC(Y+1,0,1)-y0(Y);
const todayStr=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fmtD=s=>{const [y,m,d]=s.split('-');return d+'.'+m+'.'+y};
const isoD=t=>new Date(t).toISOString().slice(0,10);
const MON=['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];

const TYPES={
  strom:{name:'Strom',unit:'kWh',mode:'meter',c:'strom',dec:1,tdec:0,form:'Stromzähler ablesen',hint:'Den Stand so eintragen, wie er auf dem Zähler steht. Den Verbrauch rechne ich aus.'},
  heizung:{name:'Heizung Kinderzimmer',unit:null,mode:'yearly',c:'heiz',dec:0,tdec:0,form:'Heizung Kinderzimmer ablesen',hint:'Der Zähler im Kinderzimmer beginnt jedes Jahr bei null. Trag den aktuellen Wert ein.'},
  heizwohn:{name:'Heizung Wohnzimmer',parent:'heizung',unit:null,mode:'yearly',c:'heiz',dec:0,tdec:0,form:'Heizung Wohnzimmer ablesen',hint:'Der Zähler im Wohnzimmer beginnt jedes Jahr bei null. Trag den aktuellen Wert ein.'},
  heizschlaf:{name:'Heizung Schlafzimmer',parent:'heizung',unit:null,mode:'yearly',c:'heiz',dec:0,tdec:0,form:'Heizung Schlafzimmer ablesen',hint:'Der Zähler im Schlafzimmer beginnt jedes Jahr bei null. Trag den aktuellen Wert ein.'},
  heizall:{name:'Heizung gesamt',parent:'heizung',all:true,unit:null,mode:'yearly',c:'heiz',dec:0,tdec:0,form:'Heizung gesamt',hint:'Zum Eintragen oben ein Zimmer wählen.'},
  kalt:{name:'Kaltwasser',unit:'m³',mode:'meter',swap:true,c:'kalt',dec:3,tdec:1,form:'Kaltwasser ablesen',hint:'Den Stand der Wasseruhr eintragen, ruhig mit Nachkommastellen.'},
  warm:{name:'Warmwasser',unit:'m³',mode:'meter',swap:true,c:'warm',dec:3,tdec:1,form:'Warmwasser ablesen',hint:'Den Stand der Wasseruhr eintragen, ruhig mit Nachkommastellen.'}
};
const ROOMS={heizung:[['heizung','Kinderzimmer'],['heizwohn','Wohnzimmer'],['heizschlaf','Schlafzimmer']]};
const BASE={...TYPES},BROOMS=ROOMS.heizung;let KEYS=[],meters=[];
/* Selbst angelegte Zähler: Kennung z + 8 Buchstaben, Art meter (läuft weiter), yearly (jedes Jahr ab null) oder room (weiteres Zimmer der Heizung) */
const OWNID=/^z[a-z]{8}$/;
function useMeters(L){
  meters=L.slice().sort((a,b)=>a.made<b.made?-1:a.made>b.made?1:a.id<b.id?-1:1);
  for(const k of Object.keys(TYPES))if(!BASE[k])delete TYPES[k];
  ROOMS.heizung=BROOMS.slice();
  for(const m of meters){
    const room=m.kind==='room',m3=m.unit==='m³',name=(room?'Heizung ':'')+m.name;
    TYPES[m.id]={name,unit:room?null:m.unit,mode:m.kind==='meter'?'meter':'yearly',swap:m.kind==='meter',c:room?'heiz':'x'+m.color,dec:room?0:m3?3:1,tdec:m3?1:0,form:name+' ablesen',
      hint:m.kind==='meter'?'Den Stand so eintragen, wie er auf dem Zähler steht. Den Verbrauch rechne ich aus.':'Dieser Zähler beginnt jedes Jahr bei null. Trag den aktuellen Wert ein.',...(room?{parent:'heizung'}:{})};
    if(room)ROOMS.heizung.push([m.id,m.name]);
  }
  KEYS=Object.keys(TYPES).filter(k=>!TYPES[k].parent);
  if(!TYPES[type])type='strom';
}
const groupOf=t=>TYPES[t].parent||t;
const groupName=t=>ROOMS[t]?'Heizung':TYPES[t].name;

let entries=[],demo=false,type='strom';
let settings={unit:'kWh',tariffs:[{from:'',price:37,base:12,ab:85}]},view='year',confirmKey=null;
/* Settings saved before tariffs had a start date hold one price: it becomes the tariff "from the start". */
function useSettings(d){
  const ok=x=>x&&['price','base','ab'].every(k=>typeof x[k]==='number');
  let L=Array.isArray(d.tariffs)?d.tariffs.filter(ok).map(x=>({from:/^\d{4}-\d\d-\d\d$/.test(x.from)?x.from:'',price:x.price,base:x.base,ab:x.ab})):[];
  if(!L.length&&ok(d))L=[{from:'',price:d.price,base:d.base,ab:d.ab}];
  settings={unit:d.unit||'kWh',tariffs:L.length?sortT(L):settings.tariffs};
}
const sortT=L=>L.sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:0);
/* Cost and instalments between two moments, tariff by tariff. at(t) is the kWh counted up to t. */
function money(at,from,to,yr){
  const L=settings.tariffs;let cost=0,ab=0;
  L.forEach((x,i)=>{const a=i?Math.max(from,day0(x.from)):from,b=i+1<L.length?Math.min(to,day0(L[i+1].from)):to;if(b<=a)return;
    const mon=(b-a)/yl(yr)*12;cost+=(at(b)-at(a))*x.price/100+x.base*mon;ab+=x.ab*mon});
  return{cost,ab};
}
const kwhAt=s=>t=>t<=s[0].t?0:interp(s,Math.min(t,s[s.length-1].t));
const tariffsIn=yr=>settings.tariffs.filter((x,i,L)=>(!i||day0(x.from)<y0(yr+1))&&(i+1>=L.length||day0(L[i+1].from)>y0(yr)));
useMeters([]);
const NOWY=new Date().getFullYear();let Y=NOWY,selM=null,picked=false;
const MONL=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const nowM=()=>new Date().getMonth();
const minY=()=>Math.min(NOWY-1,...entries.map(e=>+String(e.date).slice(0,4)).filter(n=>n>1900));

function demoData(){
  const Y=NOWY,out=[];const m={strom:41200,kalt:512.3,warm:231.04};
  for(let yr=Y-1;yr<=Y;yr++){let h=0;
    for(let mo=0;mo<12;mo++){
      const ds=yr+'-'+String(mo+1).padStart(2,'0')+'-28';
      if(T(ds)>Date.now())break;
      const w=[1.25,1.15,1.05,.9,.8,.75,.75,.8,.9,1.05,1.2,1.3][mo]*(yr===Y?.93:1);
      m.strom=Math.round((m.strom+250*w)*10)/10;out.push({id:'s'+yr+mo,type:'strom',date:ds,value:m.strom});
      h+=Math.round([2100,1800,1500,900,400,150,100,120,350,900,1500,1950][mo]*(yr===Y?.9:1));out.push({id:'h'+yr+mo,type:'heizung',date:ds,value:h});
      m.kalt=Math.round((m.kalt+6.4*(yr===Y?1.04:1)*(mo>4&&mo<8?1.25:1))*1000)/1000;out.push({id:'k'+yr+mo,type:'kalt',date:ds,value:m.kalt});
      m.warm=Math.round((m.warm+3.1*(yr===Y?.95:1)*(mo>4&&mo<8?.85:1))*1000)/1000;out.push({id:'w'+yr+mo,type:'warm',date:ds,value:m.warm});
    }}
  return out;
}

const unitOf=t=>TYPES[t].unit||settings.unit||'kWh';
/* v is what the meter shows, c runs on across a meter change (a "swap" entry: old = last value of the old meter, value = first value of the new one). */
function pts(t){
  const p=entries.filter(e=>e.type===t).map(e=>({t:T(e.date),v:e.value,e})).sort((a,b)=>a.t-b.t||(b.e.swap?1:0)-(a.e.swap?1:0));
  let q=null;for(const r of p){r.c=!q?r.v:r.e.swap?q.c+(r.e.old!=null?r.e.old-q.v:0):q.c+r.v-q.v;q=r}
  return p;
}
const cum=p=>p.map(r=>({t:r.t,v:r.c}));
function shownAt(t,at){const p=pts(t),c=interp(cum(p),at);if(c==null)return null;const r=p.filter(x=>x.t<=at).pop();return c-r.c+r.v}
function interp(p,t){if(!p.length||t<p[0].t||t>p[p.length-1].t)return null;for(let i=1;i<p.length;i++)if(t<=p[i].t){const a=p[i-1],b=p[i];return a.v+(b.v-a.v)*(t-a.t)/((b.t-a.t)||1)}return p[0].v}
const roomSeries=yr=>ROOMS.heizung.map(r=>[r[0],series(r[0],yr)]).filter(x=>x[1].length>1);
const roomsRead=()=>ROOMS.heizung.filter(r=>pts(r[0]).length).length;
/* All rooms together compare with last year only if the same rooms were read in both years. */
const comparable=(t,yr)=>!TYPES[t].all||String(roomSeries(yr).map(x=>x[0]))===String(roomSeries(yr-1).map(x=>x[0]));
const prevSeries=(t,yr)=>comparable(t,yr)?series(t,yr-1):[];
const prevSpan=(t,yr,m)=>comparable(t,yr)?monthSpan(t,yr-1,m):null;
function series(t,yr){
  if(TYPES[t].all){
    const S=roomSeries(yr).map(x=>x[1]);if(!S.length)return[];
    const end=Math.min(...S.map(s=>s[s.length-1].t)),ts=[...new Set(S.flat().map(p=>p.t))].filter(x=>x<=end).sort((a,b)=>a-b);
    return ts.map(x=>({t:x,v:S.reduce((n,s)=>n+interp(s,x),0)}));
  }
  const R=TYPES[t].mode==='meter'?cum(pts(t)):pts(t),inY=R.filter(r=>r.t>=y0(yr)&&r.t<y0(yr+1));
  if(!inY.length)return[];
  if(TYPES[t].mode==='yearly')return[{t:y0(yr),v:0},...inY.map(r=>({t:r.t,v:r.v}))];
  let base=interp(R,y0(yr)),start=y0(yr);
  if(base==null){base=inY[0].v;start=inY[0].t}
  const s=[{t:start,v:0},...inY.filter(r=>r.t>start).map(r=>({t:r.t,v:r.v-base}))];
  const end=interp(R,y0(yr+1)-1);if(end!=null&&s[s.length-1].t<y0(yr+1)-1)s.push({t:y0(yr+1)-1,v:end-base});
  return s;
}
function compare(t){
  const cur=series(t,Y);if(cur.length<2)return null;
  const last=cur[cur.length-1],frac=(last.t-y0(Y))/yl(Y);
  const prevS=prevSeries(t,Y),full=prevS.length&&prevS[0].t<y0(Y-1)+35*864e5,prev=full?interp(prevS,y0(Y-1)+frac*yl(Y-1)):null; // a year that was only read towards its end is no comparison
  const prevTotal=full&&prevS[prevS.length-1].t>y0(Y)-35*864e5?prevS[prevS.length-1].v:null;
  return{cur,prevS,val:last.v,t:last.t,frac,prev,prevTotal};
}
function delta(c){return c&&c.prev!=null&&c.prev>0?(c.val-c.prev)/c.prev*100:null}

/* Sum over the rooms of a tile. The change only counts rooms that also have a value for last year. */
function total(t){
  if(!ROOMS[t]){const c=compare(t);return c?{val:c.val,p:delta(c)}:null}
  const cs=ROOMS[t].map(r=>compare(r[0])).filter(Boolean);if(!cs.length)return null;
  const both=cs.filter(c=>c.prev!=null),a=both.reduce((n,c)=>n+c.val,0),b=both.reduce((n,c)=>n+c.prev,0);
  return{val:cs.reduce((n,c)=>n+c.val,0),p:b>0?(a-b)/b*100:null};
}
function sub(t){return(ROOMS[t]||[]).map(r=>{const c=compare(r[0]);return'<div class="d">'+esc(r[1])+' '+(c?nf(c.val,TYPES[r[0]].tdec)+' '+esc(unitOf(r[0])):'–')+'</div>'}).join('')}
function tiles(){
  $('tiles').innerHTML=KEYS.map(t=>{const T_=TYPES[t],c=total(t),u=esc(unitOf(t)),p=c?c.p:null;
    const v=c?nf(c.val,T_.tdec)+' <small>'+u+'</small>':'–';
    const d=!c?'Noch keine Werte für '+Y:p!=null?'<span class="'+(p>0?'up':'down')+'">'+(p>0?'+':'−')+nf(Math.abs(p))+' %</span> zum Vorjahr':'Vorjahr fehlt zum Vergleich';
    return '<button class="tile" data-t="'+t+'" style="--c:var(--'+T_.c+')" aria-pressed="'+(t===groupOf(type))+'"><span class="k"><span class="dot"></span>'+esc(groupName(t))+' '+Y+'</span><div class="v">'+v+'</div><div class="d">'+d+'</div>'+sub(t)+'</button>'}).join('');
  const R=ROOMS[groupOf(type)];$('rooms').hidden=!R;
  $('rooms').innerHTML=R?R.concat(roomsRead()>1?[['heizall','Alle Zimmer']]:[]).map(r=>'<button class="room" type="button" data-r="'+r[0]+'" aria-pressed="'+(r[0]===type)+'">'+esc(r[1])+'</button>').join(''):'';
}

function axis(maxV){const step=[1,2,2.5,5,10].map(k=>k*10**Math.floor(Math.log10(maxV/4))).find(s=>maxV/s<=5)||maxV/4;return{step,top:Math.ceil(maxV/step-1e-9)*step}}
const stepDec=s=>[0,1,2].find(d=>Math.abs(s*10**d-Math.round(s*10**d))<1e-6)??2;
const txt=P=>(x,y,s,a,cls)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+(a||'start')+'" font-family="Barlow,Helvetica,Arial,sans-serif" font-size="'+(cls?14:13)+'" font-weight="'+(cls?700:400)+'" fill="'+(cls?P.ink:P.mute)+'" stroke="'+P.bg+'" stroke-width="4" paint-order="stroke">'+s+'</text>';
/* Twelve pairs of bars: last year grey on the left, this year in the meter's colour on the right */
function barSVG(W,H,P,sel){
  const td=TYPES[type].tdec,u=esc(unitOf(type)),tx=txt(P),mL=8,mR=W<520?44:60,mT=30,mB=26,iw=W-mL-mR,ih=H-mT-mB,w=iw/12;
  const D=MON.map((_,m)=>[prevSpan(type,Y,m),monthSpan(type,Y,m)]);
  const {step,top}=axis(Math.max(1,...D.flat().map(x=>x?x.v:0))),Yp=v=>mT+ih-v/top*ih,bw=Math.min(22,(w-8)/2);
  let g='';
  if(sel!=null)g+='<rect x="'+(mL+sel*w)+'" y="'+mT+'" width="'+w+'" height="'+ih+'" fill="'+P.acc+'" opacity=".13"/>';
  for(let v=0;v<=top+1e-9;v+=step)g+='<line x1="'+mL+'" x2="'+(mL+iw)+'" y1="'+Yp(v)+'" y2="'+Yp(v)+'" stroke="'+P.line+'"/>'+tx(W-4,Yp(v)+4,nf(v,stepDec(step)),'end');
  const bar=(x,v,f,o)=>{const h=v/top*ih;if(h<.5)return'';const q=Math.min(4,h,bw/2),y=mT+ih-h;return '<path d="M'+x+' '+(mT+ih)+'V'+(y+q)+'Q'+x+' '+y+' '+(x+q)+' '+y+'H'+(x+bw-q)+'Q'+(x+bw)+' '+y+' '+(x+bw)+' '+(y+q)+'V'+(mT+ih)+'Z" fill="'+f+'" opacity="'+o+'"/>'};
  D.forEach(([p,c],m)=>{const mid=mL+(m+.5)*w;if(p)g+=bar(mid-1-bw,p.v,P.mute,.5);if(c)g+=bar(mid+1,c.v,P.acc,1);
    if(W>=520||m%2===((sel??0)%2))g+=tx(mid,H-6,MON[m],'middle',m===sel)});
  if(!D.flat().some(Boolean))g+=tx(mL+iw/2,mT+ih/2,'Trag zwei Stände ein, dann erscheinen die Balken','middle');
  if(sel!=null){const [p,c]=D[sel],a=sel<4?'start':sel>7?'end':'middle',x=a==='start'?mL+sel*w:a==='end'?mL+(sel+1)*w:mL+(sel+.5)*w,L=[];
    if(c)L.push(MON[sel]+' '+nf(c.v,td)+' '+u);if(p)L.push((c?'':MON[sel]+' ')+'Vorjahr '+nf(p.v,td));
    if(L.length)g+=tx(x,mT-10,L.join(', '),a,1)}
  if(P.hit)D.forEach(([p,c],m)=>{g+='<rect class="hit" data-m="'+m+'" x="'+(mL+m*w)+'" y="0" width="'+w+'" height="'+H+'"><title>'+MONL[m]+': '+Y+' '+(c?nf(c.v,td)+' '+u:'–')+', '+(Y-1)+' '+(p?nf(p.v,td)+' '+u:'–')+'</title></rect>'});
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'"><rect width="'+W+'" height="'+H+'" fill="'+P.bg+'"/>'+g+'</svg>';
}
const plot=(...a)=>view==='months'?barSVG(...a):chartSVG(...a);
const viewName=()=>view==='months'?'Verbrauch pro Monat':'Verbrauch seit 1. Januar';
function chartSVG(W,H,P,sel){
  const c=compare(type),prevS=c?c.prevS:prevSeries(type,Y),cur=c?c.cur:series(type,Y),td=TYPES[type].tdec;
  const mL=8,mR=W<520?54:70,mT=26,mB=26,iw=W-mL-mR,ih=H-mT-mB;
  const maxV=Math.max(1,...cur.map(p=>p.v),...prevS.map(p=>p.v));
  const {step,top}=axis(maxV);
  const X=(t,yr)=>mL+(t-y0(yr))/yl(yr)*iw,Yp=v=>mT+ih-v/top*ih;
  const tx=txt(P);
  let g='';
  const mx=m=>mL+(Date.UTC(Y,m,1)-y0(Y))/yl(Y)*iw;
  if(sel!=null)g+='<rect x="'+mx(sel)+'" y="'+mT+'" width="'+(mx(sel+1)-mx(sel))+'" height="'+ih+'" fill="'+P.acc+'" opacity=".13"/>';
  for(let v=0;v<=top+1e-9;v+=step){g+='<line x1="'+mL+'" x2="'+(mL+iw)+'" y1="'+Yp(v)+'" y2="'+Yp(v)+'" stroke="'+P.line+'"/>'+tx(W-4,Yp(v)+4,nf(v,stepDec(step)),'end')}
  MON.forEach((m,i)=>{if(W<520&&i%2!==((sel??0)%2))return;g+=tx((mx(i)+mx(i+1))/2,H-6,m,'middle',i===sel)});
  const path=(s,yr)=>s.map((p,i)=>(i?'L':'M')+X(p.t,yr).toFixed(1)+' '+Yp(p.v).toFixed(1)).join('');
  if(prevS.length>1)g+='<path d="'+path(prevS,Y-1)+'" fill="none" stroke="'+P.mute+'" stroke-width="2" opacity=".55"/>';
  if(cur.length>1){const l=cur[cur.length-1];
    g+='<path d="'+path(cur,Y)+'L'+X(l.t,Y)+' '+Yp(0)+'L'+X(cur[0].t,Y)+' '+Yp(0)+'Z" fill="'+P.acc+'" opacity=".14"/>';
    g+='<path d="'+path(cur,Y)+'" fill="none" stroke="'+P.acc+'" stroke-width="3.5" stroke-linejoin="round"/>';
    const lx=X(l.t,Y),ly=Yp(l.v),anc=lx>mL+iw*.7?'end':'start',dx=anc==='end'?-10:10,showL=sel==null||new Date(l.t).getUTCMonth()!==sel;
    g+='<circle cx="'+lx+'" cy="'+ly+'" r="6" fill="'+P.acc+'" stroke="'+P.bg+'" stroke-width="3"/>'+(showL?tx(lx+dx,ly-12,nf(l.v,td)+' '+esc(unitOf(type)),anc,1):'');
    if(showL&&c&&c.prev!=null)g+='<circle cx="'+lx+'" cy="'+Yp(c.prev)+'" r="4" fill="'+P.mute+'"/>'+tx(lx+dx,Yp(c.prev)+18,'Vorjahr '+nf(c.prev,td),anc);
  } else g+=tx(mL+iw/2,mT+ih/2,'Trag zwei Stände ein, dann erscheint die Kurve','middle');
  if(sel!=null){const cs=monthSpan(type,Y,sel),ps=prevSpan(type,Y,sel),u=esc(unitOf(type)),x0=mx(sel),x1=mx(sel+1);
    if(cs){const a=sel<2?'start':sel>9?'end':'middle',x=a==='start'?x0:a==='end'?x1:(x0+x1)/2;g+=tx(x,mT-8,'+'+nf(cs.v,td)+' '+u+' im Monat',a,1)}
    const up=!(cs&&ps)||cs.cum>=ps.cum;
    const pt=(s,yr,cur)=>{if(!s)return'';const x=X(s.to,yr),y=Yp(s.cum),a=x>mL+iw*.6?'end':'start',dx=a==='end'?-10:10;
      let ly=(cur?up:!up)?y-12:y+20;if(ly<mT+14)ly=y+20;
      return '<circle cx="'+x+'" cy="'+y+'" r="'+(cur?6:4.5)+'" fill="'+(cur?P.acc:P.mute)+'" stroke="'+P.bg+'" stroke-width="2.5"/>'+tx(x+dx,ly,(cur?Y+': ':'Vorjahr: ')+nf(s.cum,td)+' '+u,a,cur?1:0)};
    g+=pt(ps,Y-1,0)+pt(cs,Y,1);}
  if(P.hit)for(let m=0;m<12;m++)g+='<rect class="hit" data-m="'+m+'" x="'+mx(m)+'" y="0" width="'+(mx(m+1)-mx(m))+'" height="'+H+'"><title>'+MONL[m]+' '+Y+'</title></rect>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'"><rect width="'+W+'" height="'+H+'" fill="'+P.bg+'"/>'+g+'</svg>';
}
const VARP={bg:'var(--bg)',ink:'var(--ink)',mute:'var(--mute)',line:'var(--line)',acc:'var(--acc)',hit:true};
function draw(){const s=$('svg'),W=s.clientWidth,H=s.clientHeight;if(!W||!H)return;const out=plot(W,H,VARP,selM);s.setAttribute('viewBox','0 0 '+W+' '+H);s.innerHTML=out.replace(/^<svg[^>]*>|<\/svg>$/g,'')}
const ro=new ResizeObserver(draw);ro.observe($('fig'));

function summary(t){
  const c=compare(t),u=unitOf(t),td=TYPES[t].tdec,rows=[];
  if(!c)return{rows,note:'Ab zwei Ablesungen in '+Y+' siehst du hier die Auswertung.'};
  const bis='bis '+fmtD(isoD(c.t));
  if(t!=='strom'){
    rows.push(['Verbrauch '+bis,nf(c.val,td)+' '+u]);
    rows.push(['Vorjahr bis gleiches Datum',c.prev!=null?nf(c.prev,td)+' '+u:'–']);
    const p=delta(c);if(p!=null)rows.push(['Veränderung',(p>0?'+':'−')+nf(Math.abs(p))+' %',p>0?'up':'down']);
    rows.push(['Vorjahr gesamt',c.prevTotal!=null?nf(c.prevTotal,td)+' '+u:'–']);
    const proj=c.prev!=null&&c.prevTotal!=null&&c.prev>0?c.val/c.prev*c.prevTotal:(TYPES[t].mode==='meter'?c.val*(1+(y0(Y+1)-c.t)/Math.max(c.t-c.cur[0].t,.02*yl(Y))):null);
    if(proj!=null)rows.push(['Hochrechnung '+Y,'≈ '+nf(proj,td)+' '+u]);
    return{rows,note:(comparable(t,Y)?'':'Einen Vorjahresvergleich gibt es hier, wenn in beiden Jahren dieselben Zimmer Werte haben. ')+'Hochrechnung '+(c.prev!=null&&c.prevTotal!=null?'nach dem Verlauf des Vorjahres.':'linear nach Tagen.')};
  }
  const kwh=c.val,now=money(kwhAt(c.cur),y0(Y),c.t,Y),cost=now.cost,ab=now.ab;
  const vj=c.prev!=null&&c.prevTotal!=null&&c.prev>0;
  const projK=vj?c.val/c.prev*c.prevTotal:kwh/Math.max(c.frac,.02),end=y0(Y+1),restK=Math.max(0,projK-kwh);
  const rest=money(t=>restK*(t-c.t)/Math.max(1,end-c.t),c.t,end,Y),projC=cost+rest.cost,diff=ab-cost,diffY=ab+rest.ab-projC;
  rows.push(['Verbrauch '+bis,nf(kwh)+' kWh']);
  if(c.prev!=null)rows.push(['Vorjahr bis gleiches Datum',nf(c.prev)+' kWh']);
  rows.push(['Kosten bisher',eur(cost)],['Abschläge bisher',eur(ab)]);
  rows.push([diff>=0?'Guthaben bisher':'Nachzahlung bisher',eur(Math.abs(diff)),diff>=0?'down':'up']);
  rows.push(['Hochrechnung Jahr','≈ '+nf(projK)+' kWh · '+eur(projC)]);
  rows.push(['Zum Jahresende voraussichtlich',(diffY>=0?'+':'−')+eur(Math.abs(diffY)),diffY>=0?'down':'up']);
  const TA=tariffsIn(Y),x=TA[0];
  return{rows,note:(TA.length===1?nf(x.price,2)+' ct/kWh, '+eur(x.base)+' Grundpreis und '+eur(x.ab)+' Abschlag pro Monat.':'Mit '+TA.length+' Tarifen gerechnet: '+TA.map((z,i)=>(i?'ab '+fmtD(z.from):'zuerst')+' '+nf(z.price,2)+' ct/kWh').join(', ')+'.')+' Hochrechnung '+(vj?'nach dem Verlauf des Vorjahres.':'linear nach Tagen.')};
}
function costs(){
  const s=summary(type);
  $('costs').innerHTML='<h3>'+(type==='strom'?'Stromkosten ':esc(TYPES[type].name)+' ')+Y+'</h3>'+(s.rows.length?s.rows.map(r=>'<div class="row"><span>'+esc(r[0])+'</span><b'+(r[2]?' class="'+r[2]+'"':'')+'>'+esc(r[1])+'</b></div>').join(''):'')+'<p class="note">'+esc(s.note)+'</p>';
}

function monthSpan(t,yr,m){
  const s=series(t,yr);if(s.length<2)return null;
  const a=Date.UTC(yr,m,1),b=Date.UTC(yr,m+1,1)-1,f=s[0].t,l=s[s.length-1].t;
  if(a>l||b<f)return null;
  const aa=Math.max(a,f),bb=Math.min(b,l);if(bb<=aa)return null;
  return{v:interp(s,bb)-interp(s,aa),cum:interp(s,bb),partial:aa>a||bb<b,from:aa,to:bb};
}
const dm=t=>fmtD(isoD(t)).slice(0,6);
function monthDetail(t,yr,m){
  const T_=TYPES[t],u=unitOf(t),td=T_.tdec,nm=MONL[m],cur=monthSpan(t,yr,m),prev=prevSpan(t,yr,m),rows=[];
  const pl=x=>x&&x.partial?' ('+dm(x.from)+'–'+dm(x.to)+')':'';
  const note='Liegen Ablesungen nicht genau am Monatsende, verteile ich den Verbrauch anteilig nach Tagen.';
  if(!cur&&!prev)return{title:nm+' '+yr,rows,reads:'',note:'Für diesen Monat gibt es noch keine Werte.'};
  rows.push(['Verbrauch '+nm+' '+yr+pl(cur),cur?nf(cur.v,td)+' '+u:'–']);
  rows.push(['Verbrauch '+nm+' '+(yr-1)+pl(prev),prev?nf(prev.v,td)+' '+u:'–']);
  if(cur&&prev&&prev.v>0&&!cur.partial&&!prev.partial){const p=(cur.v-prev.v)/prev.v*100;rows.push(['Veränderung zum Vorjahresmonat',(p>0?'+':'−')+nf(Math.abs(p))+' %',p>0?'up':'down'])}
  if(t==='strom'&&cur)rows.push(['Kosten im Monat','≈ '+eur(money(kwhAt(series(t,yr)),cur.from,cur.to+1,yr).cost)]);
  if(cur)rows.push(['Summe '+yr+' bis '+dm(cur.to),nf(cur.cum,td)+' '+u]);
  if(prev)rows.push(['Summe '+(yr-1)+' bis '+dm(prev.to),nf(prev.cum,td)+' '+u]);
  if(T_.mode==='meter'&&cur){const z=shownAt(t,cur.to);if(z!=null)rows.push(['Zählerstand am '+dm(cur.to),nf(z,T_.dec)+' '+u])}
  const a=Date.UTC(yr,m,1),b=Date.UTC(yr,m+1,1);
  const rd=pts(t).filter(r=>r.t>=a&&r.t<b).map(r=>fmtD(r.e.date).slice(0,6)+' '+(r.e.swap?'Zählerwechsel':nf(r.v,T_.dec)+' '+u));
  return{title:nm+' '+yr,rows,reads:rd.length?'Ablesungen im '+nm+': '+rd.join(' · '):'Keine Ablesung in diesem Monat.',note};
}
function renderMonth(){
  const d=monthDetail(type,Y,selM);
  const canPrev=Y>minY()||selM>0,canNext=Y<NOWY||selM<nowM();
  $('month').innerHTML='<div class="mhead"><button class="nav" data-step="-1" type="button" aria-label="Monat davor"'+(canPrev?'':' disabled')+'>‹</button><h3>'+esc(d.title)+'</h3><button class="nav" data-step="1" type="button" aria-label="Nächster Monat"'+(canNext?'':' disabled')+'>›</button></div>'
    +d.rows.map(r=>'<div class="row"><span>'+esc(r[0])+'</span><b'+(r[2]?' class="'+r[2]+'"':'')+'>'+esc(r[1])+'</b></div>').join('')
    +(d.reads?'<p class="reads">'+esc(d.reads)+'</p>':'')+'<p class="note">'+esc(d.note)+' Tipp auf einen Monat im Diagramm, um ihn zu wählen.</p>';
}
function stepMonth(s){let m=selM+s,y=Y;if(m<0){m=11;y--}if(m>11){m=0;y++}if(y<minY()||y>NOWY||(y===NOWY&&m>nowM()))return;Y=y;selM=m;picked=true;render()}
/* Use between neighbouring readings, and whether it is far from what is usual for this meter */
function usage(t){
  const p=pts(t),out=[],yearly=TYPES[t].mode==='yearly';
  p.forEach((r,i)=>{const a=p[i-1],yr=new Date(r.t).getUTCFullYear();let from,v;
    if(yearly&&(!a||a.t<y0(yr))){from=y0(yr);v=r.v}else if(!a||(r.e.swap&&r.e.old==null))return;else{from=a.t;v=yearly?r.v-a.v:r.c-a.c}
    const days=Math.round((r.t-from)/864e5);if(days>=5)out.push({id:r.e.id,from,to:r.t,days,v,rate:v/days,yr})});
  return out;
}
function odd(t,u,all){
  let ref;
  if(TYPES[t].mode==='yearly'){const s=series(t,u.yr-1),sh=y0(u.yr)-y0(u.yr-1);if(s.length<2)return null;
    const a=interp(s,u.from-sh),b=interp(s,u.to-sh);if(a==null||b==null)return null;
    ref=b-a;if(Math.abs(u.v-ref)<.05*s[s.length-1].v)return null}
  else{const o=all.filter(x=>x.id!==u.id).sort((x,y)=>Math.abs(x.to-u.to)-Math.abs(y.to-u.to)).slice(0,12).map(x=>x.rate).sort((x,y)=>x-y);if(o.length<4)return null;ref=o[o.length>>1]*u.days}
  return u.v>ref*1.8?{hi:true,ref}:u.v<ref*.4?{hi:false,ref}:null;
}
/* The month whose reading is due: the last full one, or the current one from three days before its end */
function dueMonth(){
  const n=new Date();let y=n.getFullYear(),m=n.getMonth();
  if(n.getDate()<new Date(y,m+1,0).getDate()-2){m--;if(m<0){m=11;y--}}
  return{y,m,from:y+'-'+String(m+1).padStart(2,'0')+'-01'};
}
function due(){
  const q=dueMonth(),L=demo?[]:Object.keys(TYPES).filter(t=>{const g=groupOf(t);if(g==='heizung'&&q.m>4&&q.m<8)return false;
    const e=entries.filter(x=>x.type===t&&!x.swap);return e.length&&!e.some(x=>x.date>=q.from)});
  $('due').hidden=!L.length;
  const h=L.length?'<p>'+MONL[q.m]+' '+q.y+' fehlt noch. Tipp auf einen Zähler, um ihn einzutragen:</p><div>'+L.map(t=>'<button class="room" type="button" data-due="'+t+'">'+esc(TYPES[t].name)+'</button>').join('')+'</div>':'';
  if($('due').innerHTML!==h)$('due').innerHTML=h;
}
function tableRows(){
  const us=demo?[]:usage(type),od={};us.forEach(u=>{const o=odd(type,u,us);if(o)od[u.id]=o});
  const p=pts(type).slice().reverse(),T_=TYPES[type];
  return p.map((r,i)=>{const prev=p[i+1];let d='–';
    if(T_.mode==='yearly'){const sameY=prev&&new Date(prev.t).getUTCFullYear()===new Date(r.t).getUTCFullYear();d=sameY?'+'+nf(r.v-prev.v):'Jahresstart'}
    else if(prev)d=r.e.swap&&r.e.old==null?'unbekannt':'+'+nf(r.c-prev.c,T_.dec);
    return{id:r.e.id,date:fmtD(r.e.date),stand:r.e.swap?'Wechsel: '+(r.e.old!=null?'alt '+nf(r.e.old,T_.dec)+', ':'')+'neu '+nf(r.v,T_.dec):nf(r.v,T_.dec)+' '+unitOf(type),swap:!!r.e.swap,odd:od[r.e.id],d}});
}
function table(){
  const rows=tableRows();
  if(!rows.length){$('tbody').innerHTML='<tr><td colspan="4" class="empty">'+(TYPES[type].all?'Wähl oben ein Zimmer, um seine Ablesungen zu sehen.':'Noch keine Ablesungen.')+'</td></tr>';return}
  $('tbody').innerHTML=rows.map(r=>'<tr><td>'+esc(r.date)+'</td><td class="n'+(r.swap?' sw':'')+'">'+esc(r.stand)+'</td><td class="n">'+esc(r.d)+(r.odd?'<span class="odd">ungewöhnlich '+(r.odd.hi?'viel':'wenig')+'</span>':'')+'</td><td class="n">'+(demo?'':'<button class="del" data-id="'+esc(r.id)+'">Löschen</button>')+'</td></tr>').join('');
}

function render(){
  const T_=TYPES[type];
  if(!picked||selM==null){const c=compare(type);selM=c?new Date(c.t).getUTCMonth():(Y===NOWY?nowM():11)}
  if(Y===NOWY&&selM>nowM())selM=nowM();
  $('yLab').textContent=Y;$('yPrev').disabled=Y<=minY();$('yNext').disabled=Y>=NOWY;
  document.body.style.setProperty('--acc','var(--'+T_.c+')');
  tiles();
  $('ctitle').textContent=T_.name+': '+viewName();$('svg').setAttribute('aria-label',T_.name+', '+viewName());for(const b of $('seg').children)b.setAttribute('aria-pressed',b.dataset.v===view);
  confirmKey=null;$('fBtn').textContent='Speichern';$('form').hidden=!!T_.all;due();
  $('lgCur').textContent=Y;$('lgPrev').textContent=Y-1;
  $('ftitle').textContent=T_.form;
  $('fValLab').textContent=(T_.mode==='yearly'?'Wert seit Jahresbeginn':'Zählerstand')+' ('+unitOf(type)+')';
  $('fhint').textContent=T_.hint;$('swapBox').hidden=!T_.swap;
  $('mEdit').hidden=!OWNID.test(type);$('mEdit').textContent='„'+T_.name+'“ bearbeiten';
  $('ltitle').textContent='Ablesungen '+T_.name;$('banner').hidden=!demo;
  draw();costs();table();renderMonth();
}

$('tiles').addEventListener('click',ev=>{const b=ev.target.closest('.tile');if(!b)return;type=b.dataset.t;$('msg').textContent='';$('wMsg').textContent='';render()});
$('rooms').addEventListener('click',ev=>{const b=ev.target.closest('.room');if(!b)return;type=b.dataset.r;$('msg').textContent='';$('wMsg').textContent='';render();const n=$('rooms').querySelector('[data-r="'+type+'"]');if(n)n.focus({preventScroll:true})});
$('svg').addEventListener('click',ev=>{const r=ev.target.closest('.hit');if(!r)return;const m=+r.dataset.m;if(Y===NOWY&&m>nowM())return;selM=m;picked=true;render();try{$('month').scrollIntoView({block:'nearest',behavior:'smooth'})}catch(e){}});
$('month').addEventListener('click',ev=>{const b=ev.target.closest('[data-step]');if(b&&!b.disabled)stepMonth(+b.dataset.step)});
$('yPrev').addEventListener('click',()=>{if(Y>minY()){Y--;picked=true;render()}});
$('yNext').addEventListener('click',()=>{if(Y<NOWY){Y++;picked=true;render()}});

function say(t,ok,id){const m=$(id||'msg');m.textContent=t;m.className='msg '+(ok?'ok':'err')}

$('form').addEventListener('submit',async ev=>{
  ev.preventDefault();
  const date=$('fDate').value,v=num($('fVal').value),T_=TYPES[type];if(T_.all)return;
  if(!date)return say('Bitte ein Datum wählen.');
  if(v==null||v<0)return say('Bitte einen gültigen Wert eingeben, z. B. 48213,4.');
  if(demo){entries=[];demo=false}
  const p=pts(type).filter(r=>r.e.id!==type+'-'+date),before=p.filter(r=>r.t<=T(date)).pop(),after=p.find(r=>r.t>T(date));
  if(T_.mode==='meter'&&before&&v<before.v)return say('Der Stand ist kleiner als am '+fmtD(before.e.date)+' ('+nf(before.v,T_.dec)+'). Bitte prüfen.'+(T_.swap?' Neuer Zähler? Dann trag unten zuerst den Wechsel ein.':''));
  const lim=after?(after.e.swap?after.e.old:after.v):null;
  if(T_.mode==='meter'&&lim!=null&&v>lim)return say(after.e.swap?'Der Stand ist größer als der Endstand des alten Zählers vom '+fmtD(after.e.date)+' ('+nf(lim,T_.dec)+'). Bitte prüfen.':'Der Stand ist größer als der spätere vom '+fmtD(after.e.date)+'. Bitte prüfen.'+(T_.swap?' Alter Zähler? Dann trag unten zuerst den Wechsel ein.':''));
  if(T_.mode==='yearly'&&before&&before.e.date!==date&&new Date(before.t).getUTCFullYear()===+date.slice(0,4)&&v<before.v)return say('Der Wert ist kleiner als am '+fmtD(before.e.date)+'. Im selben Jahr kann er nur steigen.');
  const id=type+'-'+date,rec={type,date,value:v,saved:new Date().toISOString()};
  const old=entries,key=id+'='+v;entries=entries.filter(e=>e.id!==id).concat([{id,...rec}]);
  if(confirmKey!==key){const us=usage(type),u=us.find(x=>x.id===id),o=u&&odd(type,u,us);
    if(o){entries=old;confirmKey=key;$('fBtn').textContent='Trotzdem speichern';
      return say('Das wären '+nf(u.v,T_.tdec)+' '+unitOf(type)+' in '+u.days+' Tagen, üblich sind etwa '+nf(o.ref,T_.tdec)+'. Stimmt der Wert? Dann tipp noch einmal auf Speichern.')}}
  Y=Math.min(NOWY,+date.slice(0,4));selM=+date.slice(5,7)-1;picked=true;
  render();$('fVal').value='';
  try{await save(id,rec);
    const c=compare(type);let t='Gespeichert.';
    if(c){t+=' '+Y+' bisher '+nf(c.val,T_.tdec)+' '+unitOf(type);t+=c.prev!=null?', Vorjahr zur gleichen Zeit '+nf(c.prev,T_.tdec)+'.':'.'}
    say(t,true);
  }catch(e){say(e&&e.name==='QuotaExceededError'?'Speicher voll, bitte alte Werte löschen.':'Speichern hat nicht geklappt. Bitte noch einmal versuchen.')}
});

$('form').addEventListener('input',()=>{if(confirmKey){confirmKey=null;$('fBtn').textContent='Speichern';say('')}});
$('seg').addEventListener('click',ev=>{const b=ev.target.closest('[data-v]');if(!b)return;view=b.dataset.v;render()});
$('due').addEventListener('click',ev=>{
  const b=ev.target.closest('[data-due]');if(!b)return;const q=dueMonth(),end=isoD(Date.UTC(q.y,q.m+1,0)),td=todayStr();
  type=b.dataset.due;Y=NOWY;picked=false;$('msg').textContent='';$('wMsg').textContent='';render();$('fDate').value=end<td?end:td;
  try{$('form').scrollIntoView({block:'center'})}catch(e){}$('fVal').focus({preventScroll:true});
});
$('csvBtn').addEventListener('click',async()=>{
  const n=v=>String(v).replace('.',','),f=v=>'"'+String(v).replace(/^[=+\-@]+/,'').replace(/"/g,'""')+'"',L=[['Zähler','Datum','Stand','Einheit','Verbrauch seit davor','Zählerwechsel','Endstand alter Zähler'].join(';')];
  for(const t of Object.keys(TYPES)){const T_=TYPES[t],p=pts(t);
    p.forEach((r,i)=>{const a=p[i-1],y=T_.mode==='yearly',same=a&&a.e.date.slice(0,4)===r.e.date.slice(0,4);
      const d=y?(same?r.v-a.v:r.v):!a||(r.e.swap&&r.e.old==null)?null:r.c-a.c;
      L.push([f(T_.name),fmtD(r.e.date),n(r.v),f(unitOf(t)),d==null?'':n(+d.toFixed(3)),r.e.swap?'ja':'',r.e.old!=null?n(r.e.old):''].join(';'))})}
  const sayL=(m,ok)=>say(m,ok,'lMsg');
  try{await dl.save({filename:'Zaehlerbuch-Ablesungen-'+todayStr()+'.csv',data:new Blob(['\ufeff'+L.join('\r\n')+'\r\n'],{type:'text/csv;charset=utf-8'})});sayL('Tabelle mit '+(L.length-1)+' Einträgen gesichert.',true)}
  catch(e){const c=e&&e.code;sayL(c==='declined'?'':'Die Tabelle ließ sich hier nicht sichern. Bitte noch einmal versuchen.')}
});
$('swapForm').addEventListener('submit',async ev=>{
  ev.preventDefault();
  const t=type,T_=TYPES[t],sayW=(m,ok)=>say(m,ok,'wMsg'),date=$('wDate').value,oldS=$('wOld').value.trim(),old=oldS?num(oldS):null,v=num($('wNew').value);
  if(!T_.swap)return;
  if(!date)return sayW('Bitte das Datum des Wechsels wählen.');
  if(oldS&&(old==null||old<0))return sayW('Bitte einen gültigen Endstand eingeben oder das Feld leer lassen.');
  if(v==null||v<0)return sayW('Bitte den Startstand des neuen Zählers eingeben, meist 0.');
  if(demo){entries=[];demo=false}
  const id=t+'-'+date+'-wechsel',p=pts(t).filter(r=>r.e.id!==id),before=p.filter(r=>r.t<T(date)).pop(),after=p.find(r=>r.t>=T(date));
  if(old!=null&&before&&old<before.v)return sayW('Der Endstand ist kleiner als am '+fmtD(before.e.date)+' ('+nf(before.v,T_.dec)+'). Bitte prüfen.');
  const lim=after?(after.e.swap?after.e.old:after.v):null;
  if(lim!=null&&v>lim)return sayW('Der Startstand ist größer als der Stand vom '+fmtD(after.e.date)+' ('+nf(lim,T_.dec)+'). Bitte prüfen.');
  const rec={type:t,date,value:v,swap:true,saved:new Date().toISOString()};if(old!=null)rec.old=old;
  entries=entries.filter(e=>e.id!==id).concat([{id,...rec}]);
  Y=Math.min(NOWY,+date.slice(0,4));selM=+date.slice(5,7)-1;picked=true;render();
  try{await save(id,rec);$('wDate').value='';$('wOld').value='';$('wNew').value='0';
    sayW('Wechsel gespeichert.'+(before?'':' Für den Verbrauch davor trag oben noch einen früheren Stand des alten Zählers ein.'),true);
  }catch(e){sayW('Speichern hat nicht geklappt. Bitte noch einmal versuchen.')}
});

$('tbody').addEventListener('click',async ev=>{
  const b=ev.target.closest('.del');if(!b)return;
  if(!b.classList.contains('arm')){document.querySelectorAll('.del.arm').forEach(x=>{x.classList.remove('arm');x.textContent='Löschen'});b.classList.add('arm');b.textContent='Wirklich?';return}
  const id=b.dataset.id;entries=entries.filter(e=>e.id!==id);render();
  try{await remove(id);say('Ablesung gelöscht.',true)}catch(e){say('Löschen hat nicht geklappt.')}
});

/* PDF export of the current view */
let jsPDFp=null;
function loadPDF(){return jsPDFp||(jsPDFp=new Promise((res,rej)=>{const s=document.createElement('script');s.src='lib/jspdf.umd.min.js';s.onload=()=>window.jspdf?res(window.jspdf.jsPDF):rej();s.onerror=()=>{jsPDFp=null;rej()};document.head.appendChild(s)}))}
const latin=s=>String(s).replace(/[−–]/g,'-').replace(/≈ ?/g,'ca. ').replace(/·/g,'/').replace(/[  ]/g,' ');
function chartPNG(){return new Promise((res,rej)=>{
  const W=900,H=420,acc=getComputedStyle(document.documentElement).getPropertyValue('--'+TYPES[type].c);
  const lightAcc={strom:'#d99a00',heiz:'#e04a1c',kalt:'#1f72c4',warm:'#c4224f',x1:'#2e8b57',x2:'#7a4fc9',x3:'#0f8b94',x4:'#96603a',x5:'#b0419f',x6:'#5b6b82'}[TYPES[type].c]||acc;
  const svg=plot(W,H,{bg:'#ffffff',ink:'#15161a',mute:'#62656d',line:'#e4e5e9',acc:lightAcc},selM);
  const img=new Image();img.onload=()=>{const cv=document.createElement('canvas');cv.width=W*2;cv.height=H*2;const x=cv.getContext('2d');x.scale(2,2);x.drawImage(img,0,0);res(cv.toDataURL('image/png'))};
  img.onerror=rej;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
})}
$('pdfBtn').addEventListener('click',async()=>{
  const b=$('pdfBtn');b.disabled=true;b.textContent='Erstelle PDF …';
  try{
    const [JsPDF,png]=await Promise.all([loadPDF(),chartPNG()]);
    const d=new JsPDF({unit:'mm',format:'a4',compress:true}),T_=TYPES[type],L=15,R=195;let y=20;
    const line=()=>{d.setDrawColor(228,229,233);d.line(L,y,R,y)};
    d.setFont('helvetica','bold');d.setFontSize(20);d.text(latin('Zählerbuch - '+T_.name),L,y);
    d.setFont('helvetica','normal');d.setFontSize(10);d.setTextColor(98,101,109);d.text(latin('Stand: '+fmtD(todayStr())+(demo?'  (Beispielwerte)':'')),L,y+6);d.setTextColor(21,22,26);y+=14;
    d.setFontSize(10);KEYS.forEach((k,i)=>{const c=total(k),p=c?c.p:null,x=L+(i%2)*90,yy=y+Math.floor(i/2)*12;
      d.setFont('helvetica','bold');d.text(latin(groupName(k)+' '+Y+': '+(c?nf(c.val,TYPES[k].tdec)+' '+unitOf(k):'-')),x,yy);
      d.setFont('helvetica','normal');d.setTextColor(98,101,109);d.text(latin(p!=null?(p>0?'+':'-')+nf(Math.abs(p))+' % zum Vorjahr':'kein Vorjahresvergleich'),x,yy+5);d.setTextColor(21,22,26)});
    y+=Math.ceil(KEYS.length/2)*12+2;d.setFont('helvetica','bold');d.setFontSize(13);d.text(latin(T_.name+': '+viewName()+' ('+Y+' farbig, '+(Y-1)+' grau)'),L,y);y+=3;
    d.addImage(png,'PNG',L,y,180,84,undefined,'FAST');y+=90;
    const s=summary(type);d.setFontSize(13);d.text(latin(type==='strom'?'Stromkosten '+Y:'Auswertung '+Y),L,y);y+=6;d.setFontSize(10);
    s.rows.forEach(r=>{d.setFont('helvetica','normal');d.text(latin(r[0]),L,y);d.setFont('helvetica','bold');d.text(latin(r[1]),R,y,{align:'right'});y+=2;line();y+=4.5});
    d.setFont('helvetica','normal');d.setTextColor(98,101,109);d.setFontSize(9);d.text(d.splitTextToSize(latin(s.note),180),L,y);d.setTextColor(21,22,26);y+=10;
    const md=monthDetail(type,Y,selM);
    if(md.rows.length){if(y>220){d.addPage();y=20}
      d.setFont('helvetica','bold');d.setFontSize(13);d.text(latin('Monat '+md.title),L,y);y+=6;d.setFontSize(10);
      md.rows.forEach(r=>{d.setFont('helvetica','normal');d.text(latin(r[0]),L,y);d.setFont('helvetica','bold');d.text(latin(r[1]),R,y,{align:'right'});y+=2;line();y+=4.5});
      if(md.reads){d.setFont('helvetica','normal');d.setFontSize(9);d.setTextColor(98,101,109);const sp=d.splitTextToSize(latin(md.reads),180);d.text(sp,L,y);y+=sp.length*4+6;d.setTextColor(21,22,26)}
      if(y>260){d.addPage();y=20}}
    const rows=tableRows();
    const head=()=>{d.setFont('helvetica','bold');d.setFontSize(10);d.text('Datum',L,y);d.text('Stand',140,y,{align:'right'});d.text('Verbrauch seit davor',R,y,{align:'right'});y+=2;line();y+=5;d.setFont('helvetica','normal')};
    d.setFont('helvetica','bold');d.setFontSize(13);d.text(latin('Ablesungen '+T_.name),L,y);y+=7;head();
    if(!rows.length)d.text(latin(TYPES[type].all?'Siehe die einzelnen Zimmer.':'Noch keine Ablesungen.'),L,y);
    rows.forEach(r=>{if(y>282){d.addPage();y=20;head()}d.text(latin(r.date),L,y);d.text(latin(r.stand),140,y,{align:'right'});d.text(latin(r.d),R,y,{align:'right'});y+=6});
    const fn='Zaehlerbuch-'+T_.name.replace(/[^\wäöüÄÖÜß]+/g,'-')+'-'+todayStr()+'.pdf';
    await dl.save({filename:fn,data:d.output('blob')});
    say('PDF gesichert.',true);
  }catch(e){
    const c=e&&e.code;
    if(c==='declined')say('');else say('Das PDF ließ sich gerade nicht erstellen. Bitte noch einmal versuchen.');
  }finally{b.disabled=false;b.textContent='Als PDF sichern'}
});

let sTimer=null;
function showSettings(){
  $('sUnit').value=settings.unit;const L=settings.tariffs;
  $('tariffs').innerHTML='<h3 style="margin-top:8px">Stromtarif</h3>'+L.map((x,i)=>'<div class="tariff"><b>'+(x.from?'ab '+fmtD(x.from):'von Anfang an')+'</b><div><button class="del" type="button" data-edit="'+i+'">Ändern</button>'+(L.length>1?'<button class="del" type="button" data-rm="'+i+'">Löschen</button>':'')+'</div><span>'+nf(x.price,2)+' ct/kWh, '+eur(x.base)+' Grundpreis, '+eur(x.ab)+' Abschlag</span></div>').join('');
}
const sayG=(m,ok)=>say(m,ok,'gMsg');
$('sUnit').addEventListener('input',()=>{if(!ready)return;settings.unit=$('sUnit').value.trim()||'kWh';render();clearTimeout(sTimer);sTimer=setTimeout(()=>saveSettings().catch(()=>sayG('Speichern hat nicht geklappt. Bitte noch einmal versuchen.')),800)});
async function putTariffs(L,done){
  if(!ready)return sayG('Deine Einstellungen werden noch geladen. Bitte gleich noch einmal versuchen.');
  const old=settings.tariffs;settings.tariffs=sortT(L);showSettings();render();
  try{await saveSettings();sayG(done,true);return true}catch(e){settings.tariffs=old;showSettings();render();sayG('Speichern hat nicht geklappt. Bitte noch einmal versuchen.')}
}
$('gForm').addEventListener('submit',async ev=>{
  ev.preventDefault();
  const from=$('gFrom').value,price=num($('gPrice').value),base=num($('gBase').value),ab=num($('gAb').value);
  if([price,base,ab].some(v=>v==null||v<0))return sayG('Bitte Arbeitspreis, Grundpreis und Abschlag eintragen.');
  if(await putTariffs(settings.tariffs.filter(x=>x.from!==from).concat([{from,price,base,ab}]),'Tarif gespeichert.'))for(const k of['gFrom','gPrice','gBase','gAb'])$(k).value='';
});
$('tariffs').addEventListener('click',ev=>{
  const b=ev.target.closest('button');if(!b)return;
  if(b.dataset.edit!=null){const x=settings.tariffs[+b.dataset.edit];$('gFrom').value=x.from;$('gPrice').value=nf(x.price,2);$('gBase').value=nf(x.base,2);$('gAb').value=nf(x.ab,2);sayG('');$('gPrice').focus();return}
  if(!b.classList.contains('arm')){b.classList.add('arm');b.textContent='Wirklich?';return}
  putTariffs(settings.tariffs.filter((_,i)=>i!==+b.dataset.rm),'Tarif gelöscht.');
});

/* ---------- Speicher: nur auf diesem Gerät ---------- */
const LK='zaehlerbuch-v1',MK='zaehlerbuch-sicherung',UK='zaehlerbuch-vorher',ready=true;
let deleted={},settingsSaved='';
const own=()=>demo?[]:entries; // Beispielwerte werden nie gespeichert
function localLoad(){
  let raw=null;
  try{raw=localStorage.getItem(LK);const d=JSON.parse(raw||'null');if(d)take(d)}
  catch(e){try{if(raw)localStorage.setItem(LK+'-defekt',raw)}catch(x){}}
}
/* Fassung 1 kannte noch keinen Zeitpunkt für die Einstellungen: gespeicherte gelten als alt, aber vorhanden */
const OLD='2000-01-01T00:00:00.000Z';
function take(d){useMeters(cleanMet(d.meters));entries=clean(d.entries).list;deleted=cleanDel(d.deleted);useSettings(d.settings||{});settingsSaved=isoT(d.settingsSaved)||(d.settings?OLD:'')}
function localSave(){
  localStorage.setItem(LK,JSON.stringify({entries:own(),settings,settingsSaved,deleted,meters}));changed();
  const m=meta();if(!m.dirty){m.dirty=true;setMeta(m)}
  backupState();
}
async function save(){localSave()}
async function remove(id){deleted[id]=new Date().toISOString();localSave()}
async function saveSettings(){settingsSaved=new Date().toISOString();localSave()}
function meta(){try{return JSON.parse(localStorage.getItem(MK)||'null')||{}}catch(e){return{}}}
function setMeta(m){try{localStorage.setItem(MK,JSON.stringify(m))}catch(e){}}

/* ---------- Dateien über das Teilen-Menü sichern ---------- */
const abort=()=>Object.assign(new Error('declined'),{code:'declined'});
const dl={async save({filename,data}){
  const file=new File([data],filename,{type:data.type});
  const touch=matchMedia('(pointer:coarse)').matches;
  if(touch&&navigator.canShare&&navigator.canShare({files:[file]})){
    try{return await navigator.share({files:[file]})}
    catch(e){if(e.name==='AbortError')throw abort();if(e.name==='NotAllowedError')return tapToShare(file)}
  }
  const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}};
/* Dauert das Erstellen zu lange, verlangt das iPhone einen neuen Fingertipp */
function tapToShare(file){return new Promise((res,rej)=>{
  $('shareBar').hidden=false;const end=f=>{$('shareBar').hidden=true;f()};
  $('shareGo').onclick=()=>navigator.share({files:[file]}).then(()=>end(res),e=>end(()=>rej(e.name==='AbortError'?abort():e)));
  $('shareNo').onclick=()=>end(()=>rej(abort()));
})}

/* ---------- Sicherung ---------- */
const sayB=(m,ok)=>say(m,ok,'bMsg');
const validDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&isFinite(day0(s))&&isoD(day0(s))===s;
const okNum=v=>typeof v==='number'&&isFinite(v)&&v>=0;
const isoT=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)?s:'';
const cleanDel=d=>Object.fromEntries(Object.entries(d&&typeof d==='object'?d:{}).filter(([k,v])=>{if(!isoT(v))return false;if(OWNID.test(k))return true;const m=/^([a-z]+)-(\d{4}-\d\d-\d\d)(-wechsel)?$/.exec(k);return m&&(Object.hasOwn(BASE,m[1])||OWNID.test(m[1]))&&validDay(m[2])}));
const line=(s,n)=>String(s??'').replace(/[\p{C}\s]+/gu,' ').trim().slice(0,n).trim();
const cleanMet=L=>[...new Map((Array.isArray(L)?L:[]).filter(m=>m&&typeof m==='object'&&OWNID.test(m.id)&&line(m.name,24)&&['meter','yearly','room'].includes(m.kind))
  .map(m=>[m.id,{id:m.id,name:line(m.name,24),unit:line(m.unit,12),kind:m.kind,color:[1,2,3,4,5,6].includes(m.color)?m.color:1,made:isoT(m.made),saved:isoT(m.saved)}])).values()];
/* Übernimmt nur, was die App versteht. Die Kennung entsteht immer neu aus Zähler und Datum. */
function clean(L,own=meters){
  const by=new Map();let bad=0;
  for(const e of Array.isArray(L)?L:[]){
    const T_=!e?null:Object.hasOwn(BASE,e.type)?BASE[e.type]:own.some(m=>m.id===e.type)?{swap:true}:null;
    if(!T_||T_.all||!validDay(e.date)||!okNum(e.value)||(e.swap&&!T_.swap)){bad++;continue}
    const r={id:e.type+'-'+e.date+(e.swap?'-wechsel':''),type:e.type,date:e.date,value:e.value};
    if(e.swap){r.swap=true;if(okNum(e.old))r.old=e.old}
    if(isoT(e.saved))r.saved=e.saved;
    by.set(r.id,r);
  }
  return{list:[...by.values()],bad};
}
function backupState(){
  const m=meta(),n=own().length,d=m.last?fmtD(m.last):null,g=gGet(),cloud=syncOn()&&!g.open&&!!g.last;
  $('bNote').textContent=(syncOn()?'Deine Werte liegen auf diesem Gerät und in deinem Google Drive. Eine Datei zusätzlich schützt dich vor versehentlichem Löschen.':'Deine Werte liegen nur auf diesem Gerät. Löschst du die App, sind Werte ohne Sicherung weg.')+' Am iPhone legst du die Datei über „In Dateien sichern“ in iCloud Drive oder Google Drive ab.';
  $('bState').textContent=!n?'Noch nichts zu sichern.':cloud&&(!d||m.dirty)?(d?'Letzte Sicherungsdatei am '+d+'.':'Noch keine Sicherungsdatei.'):!d?'Noch keine Sicherung. Deine Werte liegen nur auf diesem Gerät.':m.dirty?'Letzte Sicherung am '+d+'. Seitdem hat sich etwas geändert.':'Letzte Sicherung am '+d+'. Alles gesichert.';
  $('bCard').classList.toggle('todo',!!n&&!cloud&&(!d||!!m.dirty));$('bSave').disabled=!n;
  $('bUndo').hidden=!localStorage.getItem(UK);
}
$('bSave').addEventListener('click',async()=>{
  sayB('');const body=fileOf(localState()),state=localStorage.getItem(LK);
  try{await dl.save({filename:'Zaehlerbuch-Sicherung-'+todayStr()+'.json',data:new Blob([body],{type:'application/json'})});
    setMeta({last:todayStr(),dirty:localStorage.getItem(LK)!==state});backupState();sayB('Sicherung mit '+own().length+' Ablesungen erstellt.',true)}
  catch(e){if(!e||e.code!=='declined')sayB('Die Sicherung hat nicht geklappt. Bitte noch einmal versuchen.');else sayB('Nicht gesichert, du hast abgebrochen.')}
});
let incoming=null;
const pick=()=>{sayB('');$('bFile').click()};
$('bLoad').addEventListener('click',pick);$('demoLoad').addEventListener('click',pick);
const showAsk=x=>{incoming=x;$('bAsk').hidden=!x};
$('bFile').addEventListener('change',async()=>{
  const f=$('bFile').files[0];$('bFile').value='';if(!f)return;showAsk(null);
  try{
    const d=JSON.parse((await f.text()).replace(/^\ufeff/,''));
    if(!d||d.app!=='zaehlerbuch'||!Array.isArray(d.entries))throw 0;
    if(d.format>2){sayB('Diese Sicherung stammt aus einer neueren Version der App. Bitte zuerst die App neu öffnen.');return}
    const met=cleanMet(d.meters),c=clean(d.entries,met);if(!c.list.length){sayB('In dieser Sicherung stehen keine Ablesungen.');return}
    showAsk({...c,meters:met,settings:d.settings&&typeof d.settings==='object'?d.settings:null,settingsSaved:d.settingsSaved,deleted:d.deleted,created:typeof d.created==='string'&&validDay(d.created.slice(0,10))?d.created.slice(0,10):null});
    const n=own().length;
    $('bAskText').textContent='Sicherung'+(incoming.created?' vom '+fmtD(incoming.created):'')+' mit '+c.list.length+' Ablesungen'+(c.bad?' ('+c.bad+' Einträge sind unlesbar und fehlen)':'')+'. '+(n?'Sie ersetzt alles, was jetzt in der App steht ('+n+' Ablesungen, deine Tarife'+(meters.length?' und selbst angelegte Zähler':'')+')'+(syncOn()?', auch auf deinen anderen Geräten.':'.'):'Ablesungen und Tarife werden übernommen.');
    $('bAsk').scrollIntoView({block:'center'});
  }catch(e){sayB('Das ist keine Sicherung aus dem Zählerbuch.');$('bCard').scrollIntoView({block:'center'})}
});
$('bNo').addEventListener('click',()=>showAsk(null));
/* Ersetzt den ganzen Bestand. Mit Abgleich gilt das als neueste Änderung und damit überall, sonst bleiben die alten Zeitpunkte und ein späterer Abgleich führt zusammen. */
function replaceAll(d){
  let met=cleanMet(d.meters),list=clean(d.entries,met).list,del=cleanDel(d.deleted),at=isoT(d.settingsSaved)||OLD;const set=setOf(d.settings);
  if(syncOn()){
    const now=new Date().toISOString(),cur=new Map(own().map(e=>[e.id,e])),ids=new Set(list.map(e=>e.id)),val=e=>JSON.stringify([e.value,!!e.swap,e.old??null]);
    list=list.map(e=>{const c=cur.get(e.id);return c&&val(c)===val(e)?c:{...e,saved:now}});
    del={...deleted};for(const id of cur.keys())if(!ids.has(id))del[id]=now;for(const id of ids)delete del[id];at=now;
    const have=new Map(meters.map(m=>[m.id,m])),keep=new Set(met.map(m=>m.id));
    met=met.map(m=>{const c=have.get(m.id);return c&&metVal(c)===metVal(m)?c:{...m,saved:now}});
    for(const id of have.keys())if(!keep.has(id))del[id]=now;for(const id of keep)delete del[id];
  }
  localStorage.setItem(LK,JSON.stringify({entries:list,settings:set,settingsSaved:at,deleted:del,meters:met}));changed();
}
function reloadAll(){localLoad();Y=NOWY;selM=null;picked=false;showSettings();applyEntries(entries);backupState()}
$('bYes').addEventListener('click',()=>{
  const x=incoming;if(!x)return;
  const before=localStorage.getItem(LK),had=own().length,m=meta(),old=settings;
  try{
    if(had&&before)localStorage.setItem(UK,JSON.stringify({state:before,meta:m}));
    replaceAll({entries:x.list,meters:x.meters,settings:x.settings||settings,settingsSaved:x.settings?x.settingsSaved:settingsSaved,deleted:x.deleted});
  }catch(e){settings=old;sayB('Einlesen hat nicht geklappt. Deine bisherigen Werte sind unverändert.');return}
  setMeta({last:x.created||todayStr(),dirty:x.bad>0});showAsk(null);reloadAll();
  sayB(x.list.length+' Ablesungen eingelesen.',true);
});
$('bUndo').addEventListener('click',()=>{
  try{const u=JSON.parse(localStorage.getItem(UK));replaceAll(JSON.parse(u.state));setMeta(u.meta||{});localStorage.removeItem(UK);reloadAll();sayB('Der Stand vor dem Einlesen ist wieder da.',true)}
  catch(e){sayB('Rückgängig hat nicht geklappt.')}
});

function applyEntries(list){entries=list;if(TYPES[type].all&&roomsRead()<2)type='heizung';demo=!entries.length;if(demo)entries=demoData();render()}

/* ---------- Abgleich zwischen Geräten über eine Datei im eigenen Google Drive ----------
   Jede Ablesung trägt den Zeitpunkt ihrer letzten Änderung, Löschungen werden mit Zeitpunkt vermerkt.
   Beim Zusammenführen gewinnt je Ablesung die neueste Änderung. Der Zugriff gilt nur für Dateien, die die App selbst angelegt hat (drive.file). */
const CLIENT_ID=''; // Google-Client-ID, kein Geheimnis. Leer: Eingabefeld in der App
const GK='zaehlerbuch-google',DFILE='Zaehlerbuch-Abgleich.json',GAPI='https://www.googleapis.com/';
const gGet=()=>{try{return JSON.parse(localStorage.getItem(GK)||'null')||{}}catch(e){return{}}};
const gSet=x=>{try{localStorage.setItem(GK,JSON.stringify({...gGet(),...x}))}catch(e){}};
const cidOf=s=>(/[0-9A-Za-z_-]+\.apps\.googleusercontent\.com/.exec(String(s||'').replace(/\s+/g,''))||[''])[0];
/* Die Reisekosten-App unter derselben Adresse nutzt dieselbe Client-ID */
const cid=()=>{let r='';try{r=localStorage.getItem('rk_gcid')}catch(e){}return CLIENT_ID||cidOf(gGet().cid)||cidOf(r)};
const syncOn=()=>!!gGet().on;
const token=()=>{const g=gGet();return g.token&&g.exp>Date.now()+60000?g.token:null};
let rev=0,syncing=false,syncErr='',syncTimer=null;

const setOf=d=>{const o=settings;useSettings(d&&typeof d==='object'?d:{});const r=settings;settings=o;return{unit:String(r.unit).slice(0,12),tariffs:r.tariffs}};
const metVal=m=>JSON.stringify([m.name,m.unit,m.kind,m.color,m.made]);
const stateOf=d=>({met:cleanMet(d.meters),list:clean(d.entries,cleanMet(d.meters)).list,del:cleanDel(d.deleted),set:setOf(d.settings),setAt:isoT(d.settingsSaved)});
const localState=()=>({met:meters,list:own(),del:deleted,set:settings,setAt:settingsSaved});
const canon=s=>JSON.stringify([s.list.map(e=>[e.id,e.value,e.swap?1:0,e.old??null,e.saved||'']).sort((a,b)=>a[0]<b[0]?-1:1),Object.entries(s.del).sort((a,b)=>a[0]<b[0]?-1:1),s.setAt?[s.set.unit,s.set.tariffs.map(x=>[x.from,x.price,x.base,x.ab]),s.setAt]:null,s.met.map(m=>[m.id,metVal(m),m.saved]).sort((a,b)=>a[0]<b[0]?-1:1)]);
/* Format 2 nur, sobald es eigene Zähler gibt: ältere Fassungen würden sie sonst beim Hochladen weglassen */
const fileOf=s=>JSON.stringify({app:'zaehlerbuch',format:s.met.length||Object.keys(s.del).some(k=>k[0]==='z')?2:1,created:new Date().toISOString(),entries:s.list,settings:s.set,settingsSaved:s.setAt,deleted:s.del,meters:s.met},null,1);
function merge(a,b){
  const E=new Map(),D={...a.del};
  for(const[k,v]of Object.entries(b.del))if(!(D[k]>=v))D[k]=v;
  for(const e of[...a.list,...b.list]){const o=E.get(e.id),x=e.saved||'',y=o&&(o.saved||'');if(!o||x>y||(x===y&&JSON.stringify([e.value,e.old])>JSON.stringify([o.value,o.old])))E.set(e.id,e)}
  for(const[k,v]of Object.entries(D))if(E.has(k)){if((E.get(k).saved||'')>v)delete D[k];else E.delete(k)}
  const mm=new Map();
  for(const m of[...a.met,...b.met]){const o=mm.get(m.id);if(!o||m.saved>o.saved||(m.saved===o.saved&&metVal(m)>metVal(o)))mm.set(m.id,m)}
  for(const m of[...mm.values()])if(D[m.id]){if(m.saved>D[m.id])delete D[m.id];else mm.delete(m.id)}
  const s=b.setAt&&b.setAt>=a.setAt?b:a;
  return{met:[...mm.values()],list:[...E.values()].filter(e=>BASE[e.type]||mm.has(e.type)),del:D,set:s.set,setAt:s.setAt};
}

async function gFetch(url,opt={}){
  const t=token();if(!t)throw{auth:true};
  const r=await fetch(url,{...opt,cache:'no-store',headers:{...opt.headers,Authorization:'Bearer '+t}});
  if(r.status===401){gSet({token:null});throw{auth:true}}
  if(!r.ok){let m='';try{m=(await r.json()).error.message}catch(e){}throw{text:/has not been used|disabled/i.test(m)?'Die Google Drive API ist in deinem Google-Projekt nicht eingeschaltet.':'Google Drive meldet Fehler '+r.status+'.'}}
  return r;
}
async function syncNow(){
  clearTimeout(syncTimer);
  if(!syncOn()||syncing)return;
  if(!token())return syncState();
  syncing=true;syncErr='';syncState();const start=rev;
  try{
    if(!gGet().email){const a=await(await gFetch(GAPI+'drive/v3/about?fields=user(emailAddress)')).json();gSet({email:a.user&&a.user.emailAddress||''})}
    const q=encodeURIComponent("name='"+DFILE+"' and trashed=false");
    const files=(await(await gFetch(GAPI+'drive/v3/files?q='+q+'&orderBy=createdTime&pageSize=10&fields=files(id)')).json()).files||[];
    /* Haben beide Geräte gleichzeitig eine Datei angelegt, werden alle gelesen und die älteste weitergeführt */
    const remotes=[];
    for(const f of files){
      let d=null;try{d=JSON.parse(await(await gFetch(GAPI+'drive/v3/files/'+encodeURIComponent(f.id)+'?alt=media')).text())}catch(e){if(e&&(e.auth||e.text||e instanceof TypeError))throw e}
      if(!d||d.app!=='zaehlerbuch'||!Array.isArray(d.entries))throw{text:'Die Datei „'+DFILE+'“ in Google Drive ist unlesbar. Ich lasse sie unverändert.'};
      if(d.format>2)throw{text:'Ein anderes Gerät nutzt eine neuere Fassung. Bitte die App schließen und neu öffnen.'};
      remotes.push(stateOf(d));
    }
    /* Ab hier ohne Pause bis zum Speichern, damit keine Eingabe dazwischen verloren geht */
    const L=localState(),M=remotes.reduce(merge,L),before=canon(L),after=canon(M);
    if(after!==before){
      localStorage.setItem(LK,JSON.stringify({entries:M.list,settings:M.set,settingsSaved:M.setAt,deleted:M.del,meters:M.met}));
      const newSet=JSON.stringify(M.set)!==JSON.stringify(settings);
      deleted=M.del;useMeters(M.met);settings=M.set;settingsSaved=M.setAt;if(newSet)showSettings();applyEntries(M.list);
    }
    const sent=rev;
    if((!remotes.length&&(M.list.length||M.setAt||M.met.length))||(remotes.length&&canon(remotes[0])!==after)){
      const body=fileOf(M);
      if(files.length)await gFetch(GAPI+'upload/drive/v3/files/'+encodeURIComponent(files[0].id)+'?uploadType=media&fields=id',{method:'PATCH',headers:{'Content-Type':'application/json'},body});
      else{const f=new FormData();f.append('metadata',new Blob([JSON.stringify({name:DFILE,mimeType:'application/json'})],{type:'application/json'}));f.append('file',new Blob([body],{type:'application/json'}));
        await gFetch(GAPI+'upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',body:f})}
    }
    gSet({last:Date.now(),open:rev!==sent});
  }catch(e){syncErr=e&&e.auth?'':e&&e.text||(navigator.onLine?'Google Drive ist gerade nicht erreichbar.':'')}
  syncing=false;syncState();
  if(rev!==start&&!syncErr&&token())queueSync();
}
function queueSync(){clearTimeout(syncTimer);syncTimer=setTimeout(syncNow,1200)}
function changed(){rev++;if(syncOn()){gSet({open:true});queueSync()}}

function login(silent){
  const id=cid(),st=crypto.getRandomValues(new Uint32Array(4)).join('-');if(!id)return;
  gSet({state:st});
  const p=new URLSearchParams({client_id:id,redirect_uri:location.origin+location.pathname.replace(/index\.html$/,''),response_type:'token',scope:GAPI+'auth/drive.file',state:st}),m=gGet().email;
  if(m)p.set('login_hint',m);if(silent)p.set('prompt','none');else if(!m)p.set('prompt','select_account');
  location.href='https://accounts.google.com/o/oauth2/v2/auth?'+p;
}
function backFromGoogle(){
  const h=new URLSearchParams(location.hash.slice(1));if(!h.has('access_token')&&!h.has('error'))return;
  history.replaceState(null,'',location.pathname+location.search);
  const g=gGet();if(!g.state||h.get('state')!==g.state)return;gSet({state:null});
  if(h.get('access_token')){
    if(!(h.get('scope')||'').includes('drive.file')){syncErr='Bitte bei der Google-Anmeldung den Zugriff auf Google Drive erlauben.';return}
    gSet({on:true,token:h.get('access_token'),exp:Date.now()+(+h.get('expires_in')||3600)*1000,...(g.on?{}:{open:true})})}
  else if(!/^(interaction|login|consent|account_selection)_required$/.test(h.get('error')))syncErr='Die Google-Anmeldung wurde abgebrochen.';
}
const typing=()=>!!incoming||!$('shareBar').hidden||!$('mBox').hidden||['fVal','wDate','wOld','gFrom','gPrice','gBase','gAb'].some(k=>$(k).value);
/* Google-Anmeldungen gelten eine Stunde. Danach im Hintergrund erneuern: höchstens alle 30 Minuten, nie während einer Eingabe, und nur wenn Google erreichbar ist (sonst stünde man im Keller vor einer Fehlerseite). */
async function wake(){
  if(!syncOn())return;if(token())return syncNow();
  if(!navigator.onLine||typing()||Date.now()-(gGet().tried||0)<18e5)return syncState();
  try{await fetch(GAPI+'generate_204',{mode:'no-cors',cache:'no-store',signal:AbortSignal.timeout(4000)})}catch(e){return syncState()}
  if(typing()||document.visibilityState!=='visible')return;
  gSet({tried:Date.now()});login(true);
}
function syncState(){
  const g=gGet(),on=syncOn(),t=!!token(),id=cid(),when=g.last?new Date(g.last).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
  $('gState').textContent=!on?'Verbinde iPhone und Mac jeweils einmal mit demselben Google-Konto. Danach haben beide immer dieselben Werte.':syncing?'Gleiche ab …':
    (g.open?'Es gibt Änderungen, die noch nicht abgeglichen sind.'+(when?' Zuletzt: '+when+'.':''):'Abgeglichen'+(when?' am '+when.replace(', ',' um '):'')+'.')+(!t?' Tippe auf „Jetzt abgleichen“, um dich wieder anzumelden.':'');
  $('gErr').textContent=syncErr;$('gWho').textContent=on&&g.email?'Verbunden als '+g.email:'';
  $('gCidBox').hidden=!!CLIENT_ID||on||(!!id&&!gGet().cid);
  $('gGo').textContent=on?'Jetzt abgleichen':'Mit Google verbinden';$('gGo').disabled=syncing||(!on&&!id);$('gOff').hidden=!on;
  $('gCard').classList.toggle('todo',on&&(!!syncErr||(!!g.open&&!t)));
  backupState();
}
$('gCid').value=gGet().cid||'';
$('gCid').addEventListener('input',()=>{gSet({cid:cidOf($('gCid').value)});$('gGo').disabled=!cid();$('gErr').textContent=$('gCid').value.trim()&&!cidOf($('gCid').value)?'Die Client-ID endet auf .apps.googleusercontent.com':''});
$('gGo').addEventListener('click',()=>{syncErr='';if(syncOn()&&token())syncNow();else if(!navigator.onLine){syncErr='Du bist gerade offline.';syncState()}else login(false)});
$('gOff').addEventListener('click',()=>{const b=$('gOff');if(!b.classList.contains('arm')){b.classList.add('arm');b.textContent='Wirklich trennen?';return}
  b.classList.remove('arm');b.textContent='Trennen';clearTimeout(syncTimer);syncErr='';localStorage.setItem(GK,JSON.stringify({cid:gGet().cid}));syncState()});

/* ---------- Eigene Zähler ---------- */
let editing=null;
const sayM=(m,ok)=>say(m,ok,'mMsg');
const mKind=()=>{const k=$('mKind').value;$('mUnitBox').hidden=k==='room';$('mNameLab').textContent=k==='room'?'Zimmer':'Name';$('mName').placeholder=k==='room'?'z. B. Badezimmer':'z. B. Gas'};
const readsOf=id=>own().filter(e=>e.type===id).length;
function openMeter(m){
  editing=m?m.id:null;$('mTitle').textContent=m?'Zähler bearbeiten':'Neuer Zähler';$('mName').value=m?m.name:'';$('mUnit').value=m?m.unit:'';$('mKind').value=m?m.kind:'meter';
  $('mKind').disabled=!!m&&readsOf(m.id)>0;$('mDel').hidden=!m;$('mDel').classList.remove('arm');$('mDel').textContent='Zähler löschen';
  mKind();sayM('');$('mBox').hidden=false;$('mBox').scrollIntoView({block:'center'});$('mName').focus({preventScroll:true});
}
$('mAdd').addEventListener('click',()=>openMeter(null));
$('mEdit').addEventListener('click',()=>openMeter(meters.find(m=>m.id===type)));
$('mKind').addEventListener('change',mKind);
$('mNo').addEventListener('click',()=>{$('mBox').hidden=true});
$('mForm').addEventListener('submit',ev=>{
  ev.preventDefault();
  const name=line($('mName').value,24),kind=$('mKind').value,raw=line($('mUnit').value,12),unit=kind==='room'?'':raw.replace(/^(m3|qm|cbm|kubikmeter)$/i,'m³').replace(/^kwh$/i,'kWh'),low=s=>s.toLowerCase();
  if(!name)return sayM(kind==='room'?'Bitte das Zimmer eintragen.':'Bitte einen Namen eintragen.');
  if(kind!=='room'&&!unit)return sayM('Bitte eine Einheit eintragen, z. B. kWh oder m³.');
  const taken=kind==='room'?ROOMS.heizung.filter(r=>r[0]!==editing).map(r=>r[1]):KEYS.filter(k=>k!==editing).map(groupName);
  if(taken.some(x=>low(x)===low(name)))return sayM('„'+name+'“ gibt es schon.');
  const old=meters,cur=meters.find(m=>m.id===editing),now=new Date().toISOString();
  const used=meters.filter(m=>m.kind!=='room').map(m=>m.color),color=cur?cur.color:[1,2,3,4,5,6].find(c=>!used.includes(c))||used.length%6+1;
  const id=cur?cur.id:'z'+Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>String.fromCharCode(97+b%26)).join('');
  useMeters(meters.filter(m=>m.id!==id).concat([{id,name,unit,kind,color,made:cur?cur.made:now,saved:now}]));
  try{localSave()}catch(e){useMeters(old);return sayM('Speichern hat nicht geklappt. Bitte noch einmal versuchen.')}
  $('mBox').hidden=true;type=id;picked=false;selM=null;render();
  say(cur?'Änderung gespeichert.':'„'+TYPES[id].name+'“ ist angelegt. Trag hier den ersten Stand ein.',true);
  if(!cur){$('form').scrollIntoView({block:'center'});$('fVal').focus({preventScroll:true})}
});
$('mDel').addEventListener('click',()=>{
  const b=$('mDel'),id=editing,n=readsOf(id);
  if(!b.classList.contains('arm')){b.classList.add('arm');b.textContent=n?'Wirklich? '+n+(n===1?' Ablesung geht':' Ablesungen gehen')+' verloren':'Wirklich löschen?';return}
  const oldM=meters,oldE=entries,oldD={...deleted},name=TYPES[id]?TYPES[id].name:'';
  deleted[id]=new Date().toISOString();entries=entries.filter(e=>e.type!==id);useMeters(meters.filter(m=>m.id!==id));
  try{localSave()}catch(e){deleted=oldD;entries=oldE;useMeters(oldM);return sayM('Löschen hat nicht geklappt.')}
  $('mBox').hidden=true;picked=false;applyEntries(entries);say('„'+name+'“ ist gelöscht.',true);
});

/* ---------- Start ---------- */
backFromGoogle();
$('fDate').value=todayStr();localLoad();showSettings();applyEntries(entries);syncState();wake();
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
$('install').hidden=!ios||navigator.standalone===true||matchMedia('(display-mode: standalone)').matches;
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
/* Die App bleibt auf dem iPhone oft tagelang offen: an einem neuen Tag frisch starten, außer es ist gerade etwas eingetippt */
const opened=todayStr();
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible'){if(gGet().open)syncNow();return}
  if(todayStr()!==opened&&!typing())return location.reload();
  wake();
});
addEventListener('online',wake);
setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine&&token())syncNow()},60000);
if('serviceWorker'in navigator){
  /* Neue Fassung geladen: gleich verwenden, außer es ist gerade etwas eingetippt */
  if(navigator.serviceWorker.controller)navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!typing()&&!syncing)location.reload()},{once:true});
  navigator.serviceWorker.register('sw.js').catch(()=>{});
  navigator.serviceWorker.ready.then(r=>r.active&&r.active.postMessage('fill'));
}
}
