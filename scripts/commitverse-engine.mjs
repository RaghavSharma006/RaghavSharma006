// CommitVerse: dependency-free SVG renderer. No external images or scripts in generated SVGs.
export const THEMES = {
  snake: {name:'Classic Snake',tag:'ARCADE',desc:'A slow, readable serpent eats each active day and disappears into a portal before the board resets.',accent:'#80f2ad',palette:['#17262a','#184f3b','#20845a','#40be78','#9df6ae'],duration:40},
  muncher: {name:'Commit Muncher',tag:'ARCADE',desc:'An arcade maze with blue walls, power pellets and three trailing ghosts; every route respects the walls.',accent:'#ffdc69',palette:['#222335','#39334b','#645039','#b48735','#ffda71'],duration:36},
  knight: {name:'Commit Knight',tag:'ADVENTURE',desc:'A pixel knight pauses before each sword strike, clearing enemies made from groups of actual contribution days.',accent:'#edbaff',palette:['#261e38','#43305c','#694b9a','#a17ed4','#e9baff'],duration:39},
  miner: {name:'Strip Mine',tag:'ADVENTURE',desc:'Mine a tunnel, plant TNT, retreat for the blast, then return to physically collect the revealed contribution ores.',accent:'#69d9ff',palette:['#41474d','#bd8d64','#e7bc50','#62d8e9','#7bf3b9'],duration:38},
  factory: {name:'Robot Logistics',tag:'WORLD',desc:'Eleven tiny robots fetch real contribution packages, load working elevators, and send them down to their depots.',accent:'#f1cb79',palette:['#27313b','#9b7853','#c7a052','#e6b865','#ffdf8c'],duration:34},
  garden: {name:'Commit Garden',tag:'WORLD',desc:'Flowers bloom in scattered waves while fireflies drift through the garden.',accent:'#f7b6ce',palette:['#24322e','#365c43','#4b9963','#7fce8e','#f6b6ce'],duration:25},
  singularity: {name:'Singularity',tag:'OBSERVATORY',desc:'Contribution particles spiral into a gravitational well and re-form.',accent:'#6b8cae',palette:['#101a29','#2c3a4d','#4a6a8a','#8a9ab1','#c0c8d4'],duration:22},
};
const W=980,H=222,X=31,Y=50,P=17,S=15,COLS=53,ROWS=7;
const dayMS=86400000;
const LEVELS={NONE:0,FIRST_QUARTILE:1,SECOND_QUARTILE:2,THIRD_QUARTILE:3,FOURTH_QUARTILE:4};
const xml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const round=n=>Number(n.toFixed(3));
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const pick=(a,i)=>a[((i%a.length)+a.length)%a.length];
const dateString=d=>d.toISOString().slice(0,10);
const num=(v)=>Math.max(0,Math.min(1000000,Number(v)||0));
export function sampleData(end=new Date()){
  const d=new Date(end);d.setUTCHours(0,0,0,0);
  let seed=20261130;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  return Array.from({length:365},(_,i)=>{const dt=new Date(d.getTime()-(364-i)*dayMS);const r=rng();const weekend=[0,6].includes(dt.getUTCDay());let level=r<(weekend?.56:.27)?0:r<.57?1:r<.76?2:r<.9?3:4;if(i>335&&i%5!==0)level=Math.max(level,2);return {date:dateString(dt),count:level===0?0:level*2+Math.floor(rng()*level*2),level};});
}
export function normalizeData(raw,end){
  let a=Array.isArray(raw)?raw:raw?.contributions;
  if(!Array.isArray(a)&&Array.isArray(raw?.weeks)) a=raw.weeks.flatMap(w=>w.contributionDays||[]);
  if(!Array.isArray(a))throw Error('Expected an array of {date, count, level} or a contributions array.');
  const map=new Map();
  for(const x of a){if(!x||!/^\d{4}-\d{2}-\d{2}$/.test(x.date||''))continue;const dt=new Date(x.date+'T00:00:00Z');if(!Number.isFinite(+dt)||dateString(dt)!==x.date)continue;const count=num(x.count??x.contributionCount);let level=x.level??LEVELS[x.contributionLevel];if(!Number.isFinite(+level))level=count===0?0:count<=2?1:count<=5?2:count<=9?3:4;map.set(x.date,{count,level:count===0?0:clamp(Math.round(+level)||1,1,4)});}
  if(!map.size)throw Error('No valid contribution dates were found.');
  const last=end?new Date(end):new Date([...map.keys()].sort().at(-1)+'T00:00:00Z');if(!Number.isFinite(+last))throw Error('Invalid end date.');last.setUTCHours(0,0,0,0);
  const start=new Date(last.getTime()-(last.getUTCDay()+52*7)*dayMS);
  return Array.from({length:COLS*ROWS},(_,i)=>{const d=new Date(start.getTime()+i*dayMS);const date=dateString(d);return {date,count:map.get(date)?.count||0,level:map.get(date)?.level||0,col:Math.floor(i/7),row:i%7,future:d>last};});
}
const cx=c=>X+c.col*P+S/2,cy=c=>Y+c.row*P+S/2;
function duration(theme,options){return round(theme.duration/clamp(Number(options.speed)||1,.5,2));}
function anim(attr,values,times,dur,extra=''){return `<animate attributeName="${attr}" values="${values}" keyTimes="${times}" dur="${dur}s" repeatCount="indefinite" ${extra}/>`;}
function fade(f,dur,low=.09){f=clamp(f,.015,.88);return anim('opacity',`1;1;${low};${low};1`,`0;${round(f)};${round(f+.035)};.96;1`,dur);}
function appear(f,dur){f=clamp(f,.015,.86);return anim('opacity','0;0;1;1;0',`0;${round(f)};${round(f+.06)};.96;1`,dur);}
function phase(c){return c.visit??(.04+c.col/52*.82);}
function text(x,y,s,size,color,extra=''){return `<text x="${x}" y="${y}" fill="${color}" font-family="ui-monospace, SFMono-Regular, Consolas, monospace" font-size="${size}" ${extra}>${xml(s)}</text>`;}
function circle(x,y,r,fill,extra=''){return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;}
function rect(x,y,w,h,fill,extra=''){return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;}
function move(path,dur,delay=0,rotate='0'){return `<animateMotion path="${path}" dur="${dur}s" begin="${round(delay)}s" repeatCount="indefinite" rotate="${rotate}" keyPoints="0;1;1" keyTimes="0;.9;1" calcMode="linear"/>`;}

function motionRandom(seed){
 let h=2166136261;for(const ch of String(seed))h=Math.imul(h^ch.charCodeAt(0),16777619);
 return ()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296;};
}
function fireflies(grid,t,dur){
 const rng=motionRandom(grid.motionSeed+':fireflies');let out='';
 for(let i=0;i<14;i++){const x=35+rng()*900,y=55+rng()*100,dx=18+rng()*45,dy=-10-rng()*20;
 let p='M'+round(x)+' '+round(y)+' q'+round(dx/2)+' '+round(dy)+' '+round(dx)+' 0 q'+round(-dx/2)+' '+round(-dy)+' '+round(-dx)+' 0';
 let period=round(4+rng()*7);out+='<g><animateMotion path="'+p+'" dur="'+period+'s" begin="-'+round(rng()*period)+'s" repeatCount="indefinite"/>'+circle(0,0,4,t.accent,'opacity=".12"')+'<g>'+circle(0,0,1.6,'#fff4bc')+anim('opacity','.15;1;.15','0;.5;1',round(1.8+rng()*2))+'</g></g>';
 }
 return out;
}
function singularityPro(grid,t,dur){
 const ox=W/2,oy=108,rng=motionRandom(grid.motionSeed+':gravity');
 let out='<defs><radialGradient id="gravityGlow"><stop stop-color="#8b7bb8" stop-opacity=".18"/><stop offset=".45" stop-color="#5a4a8a" stop-opacity=".08"/><stop offset="1" stop-color="#5a4a8a" stop-opacity="0"/></radialGradient><linearGradient id="accretion"><stop stop-color="#6b8cae" stop-opacity=".18"/><stop offset=".42" stop-color="#c0c8d4"/><stop offset=".75" stop-color="#8a9ab1"/><stop offset="1" stop-color="#4a6a8a" stop-opacity=".18"/></linearGradient></defs><ellipse cx="'+ox+'" cy="'+oy+'" rx="142" ry="72" fill="url(#gravityGlow)"/>';
 const particles=grid.filter(c=>c.level);
 for(const [i,c] of particles.entries()){
  const x=cx(c),y=cy(c),a=Math.atan2((y-oy)*2,x-ox),radius=Math.max(7,Math.hypot(x-ox,(y-oy)*2)),direction=i%4===0?-1:1,turns=1.1+rng()*.8;
  let p='M'+x+' '+y;
  for(let j=1;j<=24;j++){
   const q=j/24,eased=Math.pow(1-q,1.4),r=radius*eased+3*q,theta=a+direction*q*Math.PI*2*turns;
   const xx=ox+Math.cos(theta)*r,yy=oy+Math.sin(theta)*Math.min(r*.5,57);
   p+=' L'+round(clamp(xx,18,962))+' '+round(clamp(yy,44,168));
  }
  const f=clamp(c.visit??(.025+rng()*.24),.025,.26),g=round(f+.53);
  out+='<g>'+anim('opacity','0;0;1;1;0;0','0;'+round(f)+';'+round(f+.02)+';'+round(g-.025)+';'+g+';1',dur)+'<animateMotion path="'+p+'" keyPoints="0;0;1;1" keyTimes="0;'+round(f)+';'+g+';1" calcMode="linear" dur="'+dur+'s" repeatCount="indefinite"/>'+circle(0,0,2.0+c.level*.6,t.palette[c.level])+'</g>';
 }
 out+='<g transform="translate('+ox+' '+oy+')"><ellipse rx="74" ry="22" transform="rotate(-13)" stroke="#6b8cae" stroke-width="13" opacity=".10" fill="none"/><ellipse rx="69" ry="20" transform="rotate(-13)" stroke="url(#accretion)" stroke-width="4.8" fill="none"/><ellipse rx="56" ry="15" transform="rotate(18)" stroke="#8b7bb8" opacity=".52" stroke-width="1.1" fill="none"/><circle r="25" fill="#050408" stroke="#e8ecf2" stroke-width="1.35"/><path d="M-56 11Q-12 35 62 -15" stroke="#c0c8d4" stroke-width="2" stroke-linecap="round" opacity=".9" fill="none"/><g><animateTransform attributeName="transform" type="rotate" values="0;360" dur="5s" repeatCount="indefinite"/>'+circle(28,0,1.7,'#e8ecf2')+'</g><circle r="27" fill="none" stroke="#6b8cae" stroke-width="2" opacity="0">'+anim('opacity','0;0;.75;0;0','0;.75;.8;.98;1',dur)+'<animate attributeName="r" values="25;25;35;100;100" keyTimes="0;.75;.8;.98;1" dur="'+dur+'s" repeatCount="indefinite"/></circle></g>';
 return out;
}


function baseGrid(grid,t,dur,kind,light){return grid.filter(c=>!c.future).map(c=>{const tile=rect(X+c.col*P,Y+c.row*P,S,S,light&&!c.level?'#e4e9ee':t.palette[c.level],'rx="2"');return kind==='singularity'&&c.level?'<g>'+tile+fade(phase(c),dur)+'</g>':tile;}).join('');}
function garden(grid,t,dur){return grid.filter(c=>c.level).map(c=>{const x=cx(c),y=cy(c),h=4+c.level*1.7,f=phase(c);const color=c.level===4?'#f5b3d0':c.level===3?'#c3edac':'#81d893';return `<g transform="translate(${x} ${y+5})"><g>${anim('opacity','0;0;1;1;0',`0;${round(f)};${round(f+.065)};.96;1`,dur)}<animateTransform attributeName="transform" type="scale" values="0.1 0.1;0.1 0.1;1 1;1 1;0.1 0.1" keyTimes="0;${round(f)};${round(f+.065)};.96;1" dur="${dur}s" repeatCount="indefinite"/><path d="M0 0V-${h}M0 -3q-5 -5-6 -2q2 5 6 3M0 -4q5 -5 6 -2q-2 5 -6 3" stroke="#7ece90" fill="#55a96d" stroke-width=".85"/>${c.level>=3?Array.from({length:5},(_,i)=>circle(round(Math.cos(i*2*Math.PI/5)*3),round(-h+Math.sin(i*2*Math.PI/5)*3),2.3,color)).join('')+circle(0,-h,1.7,'#ffe1a2'):circle(0,-h,2.1,color)}</g></g>`;}).join('');}

const sec=v=>Number(v.toFixed(6));
const at=(s,d)=>sec(clamp(s/d,0,1));
function timeline(attr,entries,d,extra=''){
 const e=entries.slice().sort((a,b)=>a[0]-b[0]);
 if(e[0][0]>0)e.unshift([0,e[0][1]]);
 if(e.at(-1)[0]<d)e.push([d,e.at(-1)[1]]);
 return anim(attr,e.map(v=>v[1]).join(';'),e.map(v=>at(v[0],d)).join(';'),d,extra);
}
function pulse(s,d,attack=.10,decay=.35){
 return timeline('opacity',[[0,0],[s,0],[s+attack,1],[s+attack+decay,0],[d,0]],d);
}
function clearCell(s,d,low=.10){
 if(s==null)return '';
 const reset=Math.max(s+.21,d-.9+((s*7)%1)*.28);
 return timeline('opacity',[[0,1],[Math.max(0,s-.045),1],[s+.15,low],[Math.max(s+.2,reset),low],[d-.18,1],[d,1]],d);
}
function scenePlan(pace, minimum, speed){
 let points=[],time=0,distance=0;const events=[];
 function go(x,y){
  if(!points.length){points.push({x,y,time:0,dist:0});return;}
  const prev=points.at(-1),dist=Math.hypot(x-prev.x,y-prev.y);
  if(dist<.001)return;
  distance+=dist;time+=dist/P*pace;points.push({x,y,time,dist:distance});
 }
 function hold(s){time+=s;if(points.length)points.push({...points.at(-1),time});}
 function done(){
  const end=time;const total=Math.max(minimum,end+4.3);
  const scale=1/speed;
  // If a sparse calendar finishes early, retain a readable pace rather than slowing it unnaturally.
  const length=Math.max(end+4.3,Math.min(total,end+8));
  const d=sec(length*scale);const e=points.map(p=>({...p,time:p.time*scale}));
  if(!distance){go(points[0].x+1,points[0].y);return done();}
  return {points:e,path:e.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' '),
   keys:e.map(p=>sec(p.dist/distance)).concat(1).join(';'),
   times:e.map(p=>at(p.time,d)).concat(1).join(';'),
   end:end*scale,d,events:events.map(ev=>({...ev,at:ev.at*scale,hit:ev.hit*scale})),scale};
 }
 return {go,hold,done,events,get time(){return time;}};
}
const id=c=>c.col*7+c.row;
const edge=(a,b)=>a<b?a+':'+b:b+':'+a;
function adjacency(grid,blocked=new Set()){
 return grid.map(c=>[[c.col-1,c.row],[c.col+1,c.row],[c.col,c.row-1],[c.col,c.row+1]].filter(([x,y])=>x>=0&&x<COLS&&y>=0&&y<ROWS).map(([x,y])=>x*7+y).filter(j=>!blocked.has(edge(id(c),j))));
}
function makeMaze(grid,rng){
 const all=adjacency(grid),allowed=new Set(),seen=new Set([0]),stack=[0];
 while(stack.length){const i=stack.at(-1),n=all[i].filter(j=>!seen.has(j));if(!n.length){stack.pop();continue;}const j=n[Math.floor(rng()*n.length)];allowed.add(edge(i,j));seen.add(j);stack.push(j);}
 const blocked=new Set();
 for(let i=0;i<all.length;i++)for(const j of all[i])if(i<j&&!allowed.has(edge(i,j))&&rng()<.70)blocked.add(edge(i,j));
 return {blocked,adj:adjacency(grid,blocked)};
}
function bfs(adj,start,rng){
 const queue=[start],parent=new Map([[start,-1]]),dist=new Map([[start,0]]);
 for(let i=0;i<queue.length;i++){const v=queue[i],n=adj[v].slice();if(rng()<.5)n.reverse();for(const j of n)if(!parent.has(j)){parent.set(j,v);dist.set(j,dist.get(v)+1);queue.push(j);}}
 return {parent,dist};
}
function shortest(parent,target){let p=[];for(let j=target;j!==-1&&parent.has(j);j=parent.get(j))p.push(j);return p.reverse();}
function walkPlan(grid,kind,speed){
 const rng=motionRandom(grid.motionSeed+':'+kind),maze=kind==='muncher'?makeMaze(grid,rng):null,adj=maze?.adj??adjacency(grid);
 const active=grid.filter(c=>c.level&&!c.future);
 const remaining=new Set(active.map(id)),first=active.length?active[Math.floor(rng()*Math.min(16,active.length))]:grid[0];
 const plan=scenePlan(kind==='snake'?.22:.23,12,speed);let pos=id(first),visited=new Map();
 const portal=(c)=>({x:cx(c),y:c.row<3?46:174});
 const entrance=portal(first);
 if(kind==='snake'){plan.go(entrance.x,entrance.y);plan.hold(.5);const entryRow=first.row<3?0:6,dir=Math.sign(first.row-entryRow);for(let row=entryRow;;row+=dir){const c=grid[first.col*7+row];plan.go(cx(c),cy(c));if(remaining.delete(id(c)))visited.set(id(c),plan.time);if(row===first.row)break;}}else{plan.go(cx(first),cy(first));plan.hold(.5);}
 plan.go(cx(first),cy(first));if(!visited.has(pos))visited.set(pos,plan.time);remaining.delete(pos);
 while(remaining.size){
  const search=bfs(adj,pos,rng);
  const candidates=[...remaining].map(j=>({j,cost:search.dist.get(j)+rng()*1.35})).sort((a,b)=>a.cost-b.cost);
  const target=candidates[0].j;
  for(const j of shortest(search.parent,target).slice(1)){
   const c=grid[j];plan.go(cx(c),cy(c));pos=j;if(remaining.delete(j))visited.set(j,plan.time);
  }
 }
 if(kind==='snake'){plan.hold(.55);const exit=portal(grid[pos]);plan.go(exit.x,exit.y);}
 else plan.hold(.85);
 const p=plan.done();p.maze=maze;p.entrance=entrance;p.exit=portal(grid[pos]);p.cleared=Math.max(...visited.values())/speed;
 for(const [j,s] of visited)if(grid[j].level)grid[j].visit=s/speed;
 return p;
}
function motion(p,delay=0,rotate='0'){
 return '<animateMotion path="'+p.path+'" keyPoints="'+p.keys+'" keyTimes="'+p.times+'" calcMode="linear" dur="'+p.d+'s" begin="'+sec(delay)+'s" repeatCount="indefinite" rotate="'+rotate+'"/>';
}
function actorVisibility(p,delay=0){
 return timeline('opacity',[[0,0],[.05*p.scale,0],[.45*p.scale,1],[p.end,1],[Math.min(p.d-.4,p.end+.55*p.scale),0],[p.d,0]],p.d,'begin="'+sec(delay)+'s"');
}
function stageClear(p,light,label='ALL CLEAR'){
 const f=p.end+1.05*p.scale,stop=Math.min(p.d-.3,f+1.4*p.scale);
 if(stop<=f)return '';
 return '<g opacity="0">'+timeline('opacity',[[0,0],[f,0],[f+.25*p.scale,1],[stop,0],[p.d,0]],p.d)+rect(421,174,138,18,light?'#e0eee8':'#152b22','rx="9" stroke="#61d693" stroke-width=".7"')+text(490,186,label,9,light?'#217443':'#a3f7bf','text-anchor="middle" font-weight="bold" letter-spacing="1.5"')+'</g>';
}
function cellBlocks(grid,t,d,light,p){
 return grid.filter(c=>!c.future).map(c=>{
 const base=rect(X+c.col*P,Y+c.row*P,S,S,light&&!c.level?'#e6eaf0':t.palette[c.level],'rx="2"');
 if(!c.level)return base;
 return '<g>'+base+clearCell(c.visit,d)+'</g>';
 }).join('');
}
function snakeScene(grid,t,p,light){
 let out=cellBlocks(grid,t,p.d,light,p);
 const portal=(v)=>'<g><ellipse cx="'+v.x+'" cy="'+v.y+'" rx="8" ry="3.5" fill="#122e24" stroke="#66d79c" stroke-width="1"/><ellipse cx="'+v.x+'" cy="'+v.y+'" rx="5" ry="1.6" fill="#0b1418"/></g>';
 out+=portal(p.entrance)+portal(p.exit);
 for(let i=8;i>=0;i--){
  const delay=i*.105*p.scale;
  const sprite=i?rect(-5.4,-5.2,10.8,10.4,i%2?'#39b96d':'#51d181','rx="3.6" stroke="#145438" stroke-width=".7"')+rect(-2.8,-3.7,5.6,1.4,'#a6f6c1','rx=".7" opacity=".55"'):rect(-8,-6.6,16,13.2,'#8af5b0','rx="4.8" stroke="#d2ffdf" stroke-width="1"')+circle(3,-3,1.8,'#10271f')+circle(3,3,1.8,'#10271f')+'<path d="M8 0h4m0 0 2-2m-2 2 2 2" stroke="#ff919c" fill="none" stroke-width="1.2" stroke-linecap="round"/>';
  out+='<g opacity="0">'+motion(p,delay,'auto')+actorVisibility(p,delay)+sprite+'</g>';
 }
 return out+stageClear(p,light);
}
function muncherScene(grid,t,p,light){
 const d=p.d,wall=light?'#305da6':'#4975e3',wallLight=light?'#7eabf4':'#81a8ff';
 let out=rect(X-6,Y-6,COLS*P+8,ROWS*P+8,light?'#e9eefc':'#10152b','rx="7" stroke="'+wall+'" stroke-width="2.4"');
 let walls='';
 for(const e of p.maze.blocked){const [a,b]=e.split(':').map(Number),c=grid[a],n=grid[b],x=(cx(c)+cx(n))/2,y=(cy(c)+cy(n))/2;
 walls+=c.col===n.col?'M'+(x-P/2)+' '+y+'h'+P:'M'+x+' '+(y-P/2)+'v'+P;
 }
 out+='<path d="'+walls+'" stroke="'+wall+'" stroke-width="2.8" stroke-linecap="round" fill="none"/><path d="'+walls+'" stroke="'+wallLight+'" stroke-width=".65" stroke-linecap="round" fill="none" opacity=".7"/>';
 for(const c of grid.filter(c=>c.level&&!c.future)){
 const pellet=c.level>=4?circle(cx(c),cy(c),4.15,'#ffeb91','stroke="#fff9c6" stroke-width=".7"'):circle(cx(c),cy(c),1.6+c.level*.60,t.palette[c.level]);
 out+='<g>'+pellet+clearCell(c.visit,d,0)+'</g>';
 }
 const ghost=(color)=>'<path d="M-6.2 6V-1a6.2 6.2 0 0 1 12.4 0V6l-3.1-2.5L0 6l-3.1-2.5z" fill="'+color+'" stroke="#11182d" stroke-width=".75"/>'+circle(-2,-1,1.85,'#fff')+circle(2.5,-1,1.85,'#fff')+circle(-1.5,-1,1,'#203357')+circle(3,-1,1,'#203357');
 for(const [i,color] of ['#ef7188','#85d6fa','#b894ff'].entries()){let delay=(.7+i*.55)*p.scale;out+='<g opacity="0">'+motion(p,delay)+actorVisibility(p,delay)+ghost(color)+'</g>';}
 out+='<g opacity="0">'+motion(p,0,'auto')+actorVisibility(p)+'<path d="M0 0L5.8 -4A7.1 7.1 0 1 0 5.8 4Z" fill="#ffdc54" stroke="#fff4ad" stroke-width=".6"><animate attributeName="d" values="M0 0L5.8 -4A7.1 7.1 0 1 0 5.8 4Z;M0 0L7 -1A7.1 7.1 0 1 0 7 1Z;M0 0L5.8 -4A7.1 7.1 0 1 0 5.8 4Z" dur=".35s" repeatCount="indefinite"/></path></g>';
 return out+stageClear(p,light,'MAZE CLEAR');
}
function knightPlan(grid,speed){
 const rng=motionRandom(grid.motionSeed+':encounters'),plan=scenePlan(.20,12,speed),targets=[];
 for(let col=0;col<COLS;col+=3){const group=grid.filter(c=>c.col>=col&&c.col<col+3&&c.level&&!c.future);if(!group.length)continue;const c=group.slice().sort((a,b)=>b.level-a.level||b.count-a.count||id(a)-id(b))[Math.floor(rng()*Math.min(2,group.length))];targets.push({c,group});}
 const reverse=rng()<.5;if(reverse)targets.reverse();
 let x=reverse?945:24,y=110;plan.go(x,y);plan.hold(.6);
 for(const {c,group} of targets){const nx=cx(c)-7,ny=cy(c);plan.go(nx,y);plan.go(nx,ny);const at=plan.time;plan.hold(.58);const hit=plan.time;plan.hold(.55);plan.events.push({c,group,at,hit});x=nx;y=ny;}
 plan.go(reverse?22:949,y);const p=plan.done();for(const e of p.events)for(const c of e.group)c.visit=e.hit;return p;
}
function pixelKnight(p){
 const angles=[[0,-30]];for(const e of p.events)angles.push([e.at,-30],[e.hit-.12*p.scale,-78],[e.hit+.05*p.scale,68],[e.hit+.38*p.scale,-30]);angles.push([p.d,-30]);const sw='<animateTransform attributeName="transform" type="rotate" values="'+angles.map(v=>v[1]).join(";")+'" keyTimes="'+angles.map(v=>at(v[0],p.d)).join(";")+'" dur="'+p.d+'s" repeatCount="indefinite"/>';
 return '<g shape-rendering="crispEdges">'+rect(-5,-9,11,3,'#c9e0ef')+rect(-7,-6,15,9,'#8099b4')+rect(-5,-6,11,7,'#b9cee1')+rect(-4,-4,10,3,'#29344e')+rect(1,-4,2,2,'#f7f7ff')+rect(-4,2,10,7,'#8ea6bf')+rect(-7,3,4,7,'#744f9e')+rect(-5,9,4,3,'#61708b')+rect(2,9,4,3,'#61708b')+rect(5,2,3,5,'#d2e2f1')+'<g transform="translate(7 4)"><g>'+sw+'<path d="M-1 1l2-13 2-1 2 2-2 13z" fill="#e4effa" stroke="#809bb8" stroke-width=".5"/><path d="M-3 0h8" stroke="#e7b96e" stroke-width="2"/></g></g></g>';
}
function knightScene(grid,t,p,light){
 const d=p.d;let out=cellBlocks(grid,t,d,light,p);
 for(const e of p.events){const x=cx(e.c)+7,y=cy(e.c),hp=e.group.reduce((n,c)=>n+c.count,0);
 const body='<g shape-rendering="crispEdges">'+rect(x-5,y-6,10,10,'#ac65d9')+rect(x-7,y-3,14,5,'#8246b4')+rect(x-4,y-8,3,3,'#d5a1ec')+rect(x+2,y-8,3,3,'#d5a1ec')+rect(x-3,y-3,2,2,'#1b172d')+rect(x+2,y-3,2,2,'#1b172d')+rect(x-5,y+4,3,3,'#6c388e')+rect(x+3,y+4,3,3,'#6c388e')+'</g>';
 out+='<g>'+body+rect(x-7,y-12,14,2,'#34243e','rx="1"')+rect(x-7,y-12,14,2,'#f18d97','rx="1"')+clearCell(e.hit,d,0)+'</g>';
 const slash='<path d="M'+(x-15)+' '+(y-10)+' Q'+(x+8)+' '+(y-15)+' '+(x+6)+' '+(y+9)+'" fill="none" stroke="#f7e4ff" stroke-width="3.2" stroke-linecap="round"/><path d="M'+(x-13)+' '+(y-10)+' Q'+(x+6)+' '+(y-12)+' '+(x+4)+' '+(y+7)+'" fill="none" stroke="#d49dff" stroke-width="1.2"/>';
 out+='<g opacity="0">'+pulse(e.hit-.08*p.scale,d,.075*p.scale,.36*p.scale)+slash+text(x,e.c.row===0?y+17:y-17,'+'+hp,8,light?'#7c36a6':'#f4d8ff','text-anchor="middle" font-weight="bold"')+'</g>';
 }
 out+='<g opacity="0">'+motion(p)+actorVisibility(p)+pixelKnight(p)+'</g>';
 return out+stageClear(p,light,'DUNGEON CLEAR');
}

function minePlan(grid,speed){
 const rng=motionRandom(grid.motionSeed+':ore-mine'),plan=scenePlan(.145,12,speed),byId=new Map(grid.map(c=>[id(c),c])),excavation=new Map(),pickups=new Map(),events=[],swings=[];
 const mark=(c,s)=>{if(c&&!c.future)excavation.set(id(c),Math.min(excavation.get(id(c))??Infinity,s));};
 const walk=(col,row)=>{const c=byId.get(col*7+row);plan.go(cx({col}),cy({row}));mark(c,Math.max(0,plan.time-.08));};
 const take=(c)=>{if(!c.level||c.future||pickups.has(id(c)))return;plan.hold(.12);pickups.set(id(c),plan.time);plan.hold(.10);};
 const walkRow=(from,to,row,collect=false)=>{
  const dir=Math.sign(to-from);for(let col=from;;col+=dir){walk(col,row);if(collect)take(byId.get(col*7+row));if(col===to)break;}
 };
 let pos=0;walk(0,1);plan.hold(.5);
 for(let lane=0;lane<2;lane++){
  const row=lane?5:1,dir=lane?-1:1,cols=Array.from({length:Math.ceil(COLS/5)},(_,i)=>i*5);
  if(lane){cols.reverse();for(let r=2;r<=5;r++)walk(pos,r);}
  for(const col of cols){
   const end=Math.min(col+4,COLS-1),rows=lane?[4,5,6]:[0,1,2,3];
   const group=grid.filter(c=>c.col>=col&&c.col<=end&&rows.includes(c.row)&&!c.future);
   const ores=group.filter(c=>c.level&&!pickups.has(id(c)));
   const entry=dir>0?col:end,exit=dir>0?end:col;
   walkRow(pos,entry,row);pos=entry;
   if(!ores.length){walkRow(entry,exit,row);pos=exit;continue;}
   // Work the tunnel face before placing a fictional game bomb.
   const target=clamp(col+2+(rng()<.5?0:1),col,end);
   walkRow(pos,target,row);pos=target;
   let swingAt=plan.time;plan.hold(.48);swings.push({at:swingAt,hit:plan.time});
   const plant=plan.time;plan.hold(.45);
   const retreat=clamp(target-dir*3,0,COLS-1);
   walkRow(target,retreat,row);pos=retreat;
   plan.hold(.85);const blast=plan.time;
   for(const c of group)mark(c,blast);
   plan.hold(.75);const returnAt=plan.time;
   walkRow(retreat,entry,row);pos=entry;
   // Traverse the revealed chamber, visiting and collecting each ore at its original cell.
   const order=rows.slice().sort((a,b)=>Math.abs(a-row)-Math.abs(b-row)||a-b);
   let currentRow=row;
   for(let k=0;k<order.length;k++){
    const r=order[k],targets=ores.filter(c=>c.row===r).sort((a,b)=>(k%2?-dir:dir)*(a.col-b.col));
    if(!targets.length)continue;
    for(let rr=currentRow;rr!==r;){rr+=Math.sign(r-rr);walk(pos,rr);}currentRow=r;
    for(const c of targets){walkRow(pos,c.col,r,true);pos=c.col;take(c);}
   }
   for(let rr=currentRow;rr!==row;){rr+=Math.sign(row-rr);walk(pos,rr);}
   walkRow(pos,exit,row);pos=exit;
   events.push({target:{col:target,row},group,ores,plant,blast,returnAt,complete:plan.time,retreat:{col:retreat,row}});
  }
 }
 plan.go(cx({col:pos}),175);plan.hold(.2);
 const p=plan.done(),s=p.scale;
 p.events=events.map(e=>({...e,plant:e.plant*s,blast:e.blast*s,returnAt:e.returnAt*s,complete:e.complete*s}));
 p.swings=swings.map(e=>({at:e.at*s,hit:e.hit*s}));
 p.excavation=new Map([...excavation].map(([k,v])=>[k,v*s]));
 p.pickups=new Map([...pickups].map(([k,v])=>[k,v*s]));
 // Ores already exposed by tunnel digging are still collected only after their sector blast.
 for(const e of p.events)for(const c of e.ores)if(p.pickups.has(id(c)))p.excavation.set(id(c),Math.min(p.excavation.get(id(c))??e.blast,e.blast));
 return p;
}
const oreColors=['','#d6a271','#f4c85a','#67d5ee','#83f5c0'];
function caveOre(x,y,level,size=3.6){
 const k=level||1,c=oreColors[k];return '<g shape-rendering="crispEdges">'+rect(x-size,y-size/2,size*2,size,c)+rect(x-size/2,y-size,size,size*2,c)+rect(x-size/2,y-size/2,size/2,size/2,'#fff6d5','opacity=".9"')+rect(x,y+size/2,size,size/2,'#102b34','opacity=".28"')+'</g>';
}
function mineRock(c){
 const x=X+c.col*P,y=Y+c.row*P,col=['#363b40','#3b4044','#41464a','#383e44','#3f4447'][(c.col*17+c.row*13)%5];
 let s=rect(x-.8,y-.8,14.6,14.6,col,'rx=".4" stroke="#24292d" stroke-width=".45"')+rect(x+.4,y+.4,12,.8,'#646a6b','opacity=".4"');
 for(let j=0;j<2;j++)s+=rect(x+((c.col*13+c.row*5+j*7)%10),y+3+j*5,2.6,1,'#242a2f','opacity=".5"');
 return s;
}
function pixelMiner(p){
 const face=[[0,1]];let direction=1;for(let i=1;i<p.points.length;i++){const a=p.points[i-1],b=p.points[i];const dx=b.x-a.x;if(Math.abs(dx)>.01&&Math.sign(dx)!==direction){direction=Math.sign(dx);face.push([a.time,direction]);}}face.push([p.d,1]);const facing='<animateTransform attributeName="transform" type="scale" calcMode="discrete" values="'+face.map(v=>v[1]+' 1').join(';')+'" keyTimes="'+face.map(v=>at(v[0],p.d)).join(';')+'" dur="'+p.d+'s" repeatCount="indefinite"/>';
 const turns=[[0,-25]];for(const e of p.swings)turns.push([e.at,-25],[e.hit-.12*p.scale,-82],[e.hit+.02*p.scale,54],[e.hit+.15*p.scale,-25]);turns.push([p.d,-25]);
 const swing='<animateTransform attributeName="transform" type="rotate" values="'+turns.map(v=>v[1]).join(';')+'" keyTimes="'+turns.map(v=>at(v[0],p.d)).join(';')+'" dur="'+p.d+'s" repeatCount="indefinite"/>';
 return '<g shape-rendering="crispEdges">'+facing+rect(-4,-8,8,2,'#6d5747')+rect(-4,-6,8,5,'#c99b72')+rect(1,-5,1.5,1.5,'#242e37')+rect(-4,-1,8,6,'#4faab0')+rect(-5.5,0,2,5,'#c99b72')+rect(-3.5,5,3,4,'#4d5b91')+rect(.5,5,3,4,'#4d5b91')+rect(-4,9,4,1.5,'#303a40')+rect(.5,9,4,1.5,'#303a40')+'<g transform="translate(4 1)"><g>'+swing+'<path d="M0 1l4-8" stroke="#ad8557" stroke-width="1.5"/><path d="M0-8h8v2H6v-1H0z" fill="#94e8e9"/></g></g></g>';
}
function timedWindow(start,end,d,fadeIn=.10,fadeOut=.12){
 fadeIn=Math.min(fadeIn,Math.max(0,end-start)*.4);fadeOut=Math.min(fadeOut,Math.max(0,end-start)*.4);
 return timeline('opacity',[[0,0],[Math.max(0,start),0],[Math.min(end,start+fadeIn),1],[Math.max(start+fadeIn,end-fadeOut),1],[end,0],[d,0]],d);
}
function moveTrack(entries,d){
 const a=entries.slice().sort((x,y)=>x[0]-y[0]);if(a[0][0]>0)a.unshift([0,a[0][1],a[0][2]]);if(a.at(-1)[0]<d)a.push([d,a.at(-1)[1],a.at(-1)[2]]);
 return '<animateTransform attributeName="transform" type="translate" values="'+a.map(v=>sec(v[1])+' '+sec(v[2])).join(';')+'" keyTimes="'+a.map(v=>at(v[0],d)).join(';')+'" calcMode="linear" dur="'+d+'s" repeatCount="indefinite"/>';
}
function countBar(events,d,total,light,label,y=181){
 let n=0,entries=[[0,0]];for(const e of events.slice().sort((a,b)=>a.at-b.at)){entries.push([Math.max(0,e.at-.05),total?Math.min(1,n/total)*99:0]);n+=e.count;entries.push([e.at,total?Math.min(1,n/total)*99:0]);}
 entries.push([d-.85,total?99:0],[d-.15,0],[d,0]);
 const x=32,fg=light?'#39766c':'#7ad9c3';
 return text(x,y-3,label,8,light?'#41505a':'#91a9b4','font-weight="bold" letter-spacing=".8"')+rect(x+112,y-9,99,7,light?'#d2e1e0':'#23323a','rx="3.5"')+'<rect x="'+(x+112)+'" y="'+(y-9)+'" width="0" height="7" rx="3.5" fill="'+fg+'">'+timeline('width',entries,d)+'</rect>'+text(x+217,y-3,total.toLocaleString('en-US')+' total',8,light?'#41505a':'#91a9b4');
}
function mineScene(grid,t,p,light){
 const d=p.d,oreCount=grid.filter(c=>c.level&&!c.future).reduce((n,c)=>n+c.count,0);
 const blastFor=new Map();for(const e of p.events)for(const c of e.ores)blastFor.set(id(c),e.blast);
 let terrain=rect(X-5,Y-5,COLS*P+8,ROWS*P+8,'#161e23','rx="3" stroke="#465058" stroke-width=".8"'),drops='',fx='';
 for(const c of grid.filter(c=>!c.future)){
  const x=cx(c),y=cy(c),open=p.excavation.get(id(c)),picked=p.pickups.get(id(c)),drop=c.level?caveOre(x,y,c.level):'';
  terrain+='<g>'+mineRock(c)+clearCell(open,d,0)+'</g>';
  if(!c.level)continue;
  // Ore flecks stay at the date's real position until the reveal, then a distinct pickup remains.
  const blast=blastFor.get(id(c));terrain+='<g>'+caveOre(x,y,c.level,2.3)+clearCell(blast,d,0)+'</g>';
  if(picked!=null&&open!=null){
   const reveal=Math.min((blast??open)+.13*p.scale,picked-.05*p.scale);
   const hover='<animateTransform attributeName="transform" type="translate" values="0 -1;0 1;0 -1" dur="'+(1.45*p.scale)+'s" repeatCount="indefinite"/>';
   drops+='<g data-ore="'+c.date+'" data-count="'+c.count+'" data-reveal="'+sec(reveal)+'" data-pickup="'+sec(picked)+'" opacity="0">'+timedWindow(Math.max(0,reveal),picked+.05*p.scale,d,.12*p.scale,.08*p.scale)+'<g>'+hover+circle(x,y,6,oreColors[c.level],'opacity=".09"')+drop+'</g></g>';
   fx+='<g opacity="0">'+pulse(picked-.02*p.scale,d,.07*p.scale,.27*p.scale)+circle(x,y,6,'none','stroke="'+oreColors[c.level]+'" stroke-width="1"')+text(x,y-6,'+'+c.count,6.5,'#c8ffdd','text-anchor="middle" font-weight="bold"')+'</g>';
  }
 }
 for(const e of p.events){
  const x=cx(e.target),y=cy(e.target),b=e.blast,plant=e.plant,scale=p.scale;
  // A game-only TNT block: place, flash, then disappear exactly as the animated blast starts.
  fx+='<g data-bomb="1" data-plant="'+sec(plant)+'" data-blast="'+sec(b)+'" data-return="'+sec(e.returnAt)+'" data-complete="'+sec(e.complete)+'" opacity="0">'+timedWindow(plant,b,d,.10*scale,.07*scale)+rect(x-5.6,y-5.6,11.2,11.2,'#b9433c','stroke="#ffae89" stroke-width=".6"')+rect(x-5.6,y-2,11.2,4,'#f4e6c7')+text(x,y+1.1,'TNT',4.3,'#412c2c','text-anchor="middle" font-weight="bold"')+'<g opacity="0">'+rect(x-5.6,y-5.6,11.2,11.2,'#fff5d2','opacity=".65"')+anim('opacity','0;.85;0','0;.55;1',.29*scale)+'</g></g>';
  const start=b-.025*scale,end=b+.68*scale;
  fx+='<g opacity="0">'+pulse(start,d,.10*scale,.50*scale)+'<ellipse cx="'+x+'" cy="'+y+'" rx="5" ry="5" fill="none" stroke="#ffe8ae" stroke-width="2"><animate attributeName="rx" values="5;5;48;48" keyTimes="0;'+at(b,d)+';'+at(end,d)+';1" dur="'+d+'s" repeatCount="indefinite"/><animate attributeName="ry" values="5;5;34;34" keyTimes="0;'+at(b,d)+';'+at(end,d)+';1" dur="'+d+'s" repeatCount="indefinite"/></ellipse><path d="M'+x+' '+(y-19)+'l5 12 13-5-6 11 13 4-13 3 6 11-13-5-5 12-4-12-13 5 6-11-13-3 13-4-6-11 13 5z" fill="#ffce73" stroke="#fff4cc" stroke-width="1.6"/>'+circle(x,y,6,'#fff9df')+'</g>';
  for(let j=0;j<9;j++){let a=j*Math.PI*2/9,dx=Math.cos(a)*(16+j%3*10),dy=Math.sin(a)*18;fx+='<g opacity="0">'+pulse(b,d,.10*scale,.57*scale)+moveTrack([[b,x,y],[b+.67*scale,x+dx,y+dy]],d)+rect(-1.5,-1.5,3,3,j%3===0?'#f4ba70':'#819197')+'</g>';}
  // The blast exposes the contribution ore; this count summarizes the actual ore revealed.
  fx+='<g opacity="0">'+timedWindow(b+.2*scale,b+.7*scale,d,.12*scale,.12*scale)+text(x,Math.max(Y+8,y-19),e.ores.length+' ORE',7.4,'#ffe3a0','text-anchor="middle" font-weight="bold"')+'</g>';
  const tx=clamp(x-18,35,930),ty=y+7;
  terrain+='<g opacity="0">'+timedWindow(b+.45*scale,d-.3,d,.15*scale,.2)+circle(tx,ty-4,6,'#ffce82','opacity=".11"')+rect(tx-1,ty-3,2,5,'#99724b')+rect(tx-1.8,ty-6,3.6,3.6,'#edb961')+rect(tx-.7,ty-5.8,1.4,1.5,'#fff1b1')+'</g>';
 }
 let status='';for(const e of p.events){const before=p.swings.find(s=>s.hit===e.plant)?.at??e.plant-.48*p.scale;for(const [a,b,label,color] of [[before,e.plant,'DIGGING','#a8dce7'],[e.plant,e.blast,'TNT / RETREAT','#ffc37b'],[e.blast,e.returnAt,'ORE REVEALED','#ffe2a1'],[e.returnAt,e.complete,'COLLECTING','#a1efd0']]){if(b<=a)continue;status+='<g opacity="0">'+timedWindow(Math.max(0,a),b,d,.09*p.scale,.08*p.scale)+rect(417,175,146,13,'#18232a','rx="6" stroke="'+color+'" stroke-width=".5"')+text(490,184,label,7.2,color,'text-anchor="middle" font-weight="bold" letter-spacing=".9"')+'</g>';}}
 const collected=[...p.pickups].map(([k,v])=>({at:v,count:grid[k].count}));
 const hud=countBar(collected,d,oreCount,light,'ORE COLLECTED',187);
 const actor='<g opacity="0">'+motion(p)+actorVisibility(p)+pixelMiner(p)+'</g>';
 return terrain+drops+fx+actor+hud+status+stageClear(p,light,'MINE CLEARED');
}
function trackBuilder(pace,speed){
 let pos=null,time=0;const entries=[];
 function to(x,y){if(pos){const delta=Math.hypot(x-pos[0],y-pos[1]);if(delta<.001)return;time+=delta/P*pace/speed;}pos=[x,y];entries.push([time,x,y]);}
 function wait(s){time+=s/speed;if(pos)entries.push([time,...pos]);}
 function until(t){if(t>time){time=t;entries.push([time,...pos]);}}
 return {to,wait,until,entries,get time(){return time;},get pos(){return pos;}};
}
function logisticsPlan(grid,speed){
 const rng=motionRandom(grid.motionSeed+':robot-fleet'),districts=[],deliveries=[];
 const baseY=178;
 for(let start=0;start<COLS;start+=5){
  const end=Math.min(COLS-1,start+4),x=X+(end+1)*P-1.8,dock=x-9.2;
  const cells=grid.filter(c=>c.col>=start&&c.col<=end&&c.level&&!c.future);
  const robot=trackBuilder(.16,speed),lift=[],trips=[];
  robot.to(dock,baseY-7);robot.wait(.3+rng()*1.4);lift.push([0,x,baseY]);
  const remaining=cells.slice();let ly=baseY,liftReady=0;
  while(remaining.length){
   const [px,py]=robot.pos;
   const ranked=remaining.map(c=>({c,score:Math.abs(cx(c)-px)+Math.abs(cy(c)-py)*.72+rng()*P*1.25})).sort((a,b)=>a.score-b.score);
   const c=ranked[0].c;remaining.splice(remaining.indexOf(c),1);
   const y=cy(c);
   robot.to(dock,y);robot.to(cx(c),y);robot.wait(.22);const pickup=robot.time;
   robot.to(dock,y);const atDock=robot.time;
   const liftStart=Math.max(liftReady,atDock-.4/speed),arrive=liftStart+(Math.abs(ly-y)*.007+.20)/speed;
   lift.push([liftStart,x,ly],[arrive,x,y]);
   robot.until(Math.max(atDock,arrive));robot.wait(.19);const load=robot.time;
   robot.wait(.14);const descend=robot.time;
   const unload=descend+(Math.abs(baseY-y)*.009+.25)/speed;
   lift.push([load,x,y],[descend,x,y],[unload,x,baseY],[unload+.24/speed,x,baseY]);
   const delivered=unload+.24/speed;liftReady=delivered;ly=baseY;
   trips.push({c,pickup,atDock,load,descend,unload,delivered,x,dock,y,baseY});
   deliveries.push({at:delivered,count:c.count});
   // The bot immediately starts its next trip while its elevator is unloading.
  }
  robot.to(dock,baseY-7);districts.push({x,dock,robot,lift,trips,baseY});
 }
 const end=Math.max(5,...districts.map(q=>q.robot.time),...deliveries.map(q=>q.at));
 return {districts,deliveries,d:sec(end+3/speed),speed};
}
function robotSprite(color){
 return '<g shape-rendering="crispEdges">'+rect(-4.7,-4.8,9.4,8.5,'#293a48','rx="1.3" stroke="'+color+'" stroke-width=".65"')+rect(-3.4,-3.8,6.8,4,'#b2d9e4','rx=".9"')+rect(-2.4,-3,1.6,1.6,'#162b38')+rect(.8,-3,1.6,1.6,'#162b38')+rect(-3,1.2,6,1.3,color,'rx=".5"')+rect(-5,3,3,2.6,'#748998','rx=".5"')+rect(2,3,3,2.6,'#748998','rx=".5"')+'<path d="M0-4.8v-2.3" stroke="'+color+'" stroke-width=".8"/>'+circle(0,-7.5,.9,color)+'</g>';
}
function packageSprite(color){
 return rect(-3.8,-3.6,7.6,7.2,color,'rx=".65" stroke="#f1d69c" stroke-width=".55"')+rect(-.7,-3.6,1.4,7.2,'#ffe8bc','opacity=".7"')+rect(-3.6,-.7,7.2,1.4,'#ffe8bc','opacity=".55"');
}
function factoryScene(grid,t,options,light){
 const speed=clamp(Number(options.speed)||1,.5,2),p=logisticsPlan(grid,speed),d=p.d,total=grid.filter(c=>c.level&&!c.future).reduce((n,c)=>n+c.count,0);
 const floor=light?'#e4e9ef':'#1b2832',rail=light?'#7997a5':'#698c9f',mint='#90d9df';
 let base=rect(X-5,Y-5,COLS*P+9,ROWS*P+10,light?'#f1f5f6':'#111b24','rx="3" stroke="'+rail+'" stroke-width=".6"'),crates='',machinery='',bots='',payloads='';
 for(const c of grid.filter(c=>!c.future))base+=rect(X+c.col*P,Y+c.row*P,S,S,floor,'rx="1.5" stroke="'+(light?'#d7e0e7':'#2a3a46')+'" stroke-width=".5"');
 for(const [i,q] of p.districts.entries()){
  const x=q.x,baseY=q.baseY,color=['#8ed5df','#9ce3ac','#f4c47d','#b5a7f3'][i%4];
  base+='<path d="M'+(x-4.4)+' 46V181M'+(x+4.4)+' 46V181" stroke="'+rail+'" stroke-width="1.05" opacity=".85"/><path d="M'+x+' 48V179" stroke="'+rail+'" stroke-dasharray="2 5" stroke-width=".6" opacity=".65"/>';
  base+=rect(x-8,baseY+1,16,7,light?'#c2d6df':'#263a45','rx="1.2" stroke="'+rail+'" stroke-width=".6"')+rect(x-6,baseY+3,12,2,color,'opacity=".55" rx=".5"');
  machinery+='<g data-lift="'+i+'">'+moveTrack(q.lift,d)+rect(-5.8,-5.2,11.6,9.5,light?'#bdd2dc':'#3a5667','rx="1.2" stroke="'+color+'" stroke-width=".8"')+rect(-4,-3.6,8,5.1,light?'#ebf2f5':'#1a2d39','rx=".5"')+rect(-6,2.2,12,2.2,color,'rx=".5"')+circle(4,-4.1,.8,'#ecffce')+'</g>';
  bots+='<g data-robot="'+i+'">'+moveTrack(q.robot.entries,d)+robotSprite(color)+'</g>';
  for(const trip of q.trips){
   const c=trip.c,y=trip.y,x0=cx(c),x1=trip.dock,x2=trip.x,col=t.palette[c.level],s=1/speed;
   crates+='<g transform="translate('+x0+' '+y+')">'+packageSprite(col)+clearCell(trip.pickup,d,0)+'</g>';
   // The carried package follows the exact robot return track, transfers to the platform, then rides it to the depot.
   payloads+='<g data-package="'+c.date+'" data-count="'+c.count+'" data-pickup="'+sec(trip.pickup)+'" data-load="'+sec(trip.load)+'" data-delivery="'+sec(trip.delivered)+'" opacity="0">'+timedWindow(trip.pickup,trip.delivered,d,.07*s,.07*s)+moveTrack([[trip.pickup,x0,y-6],[trip.atDock,x1,y-6],[trip.load-.19*s,x1,y-6],[trip.load,x2,y-1],[trip.descend,x2,y-1],[trip.unload,x2,trip.baseY-1],[trip.delivered,x2,trip.baseY+4]],d)+packageSprite(col)+'</g>';
   machinery+='<g opacity="0">'+pulse(trip.delivered-.07*s,d,.06*s,.24*s)+rect(x-7,baseY+2,14,3,color,'rx="1"')+'</g>';
  }
 }
 return {dur:d,fx:base+crates+machinery+bots+payloads+countBar(p.deliveries,d,total,light,'CARGO DELIVERED',198),ownGrid:true};
}

function makeScene(grid,key,t,options,light){
 const speed=clamp(Number(options.speed)||1,.5,2);
 if(key==='snake'||key==='muncher'){const p=walkPlan(grid,key,speed);return {dur:p.d,fx:key==='snake'?snakeScene(grid,t,p,light):muncherScene(grid,t,p,light),ownGrid:true};}
 if(key==='knight'){const p=knightPlan(grid,speed);return {dur:p.d,fx:knightScene(grid,t,p,light),ownGrid:true};}
 if(key==='miner'){const p=minePlan(grid,speed);return {dur:p.d,fx:mineScene(grid,t,p,light),ownGrid:true};}
 const dur=duration(t,options);
 if(key==='factory')return factoryScene(grid,t,options,light);
 const rng=motionRandom(grid.motionSeed+':'+key);
 if(key==='garden')for(const c of grid)c.visit=.035+rng()*.73;
 if(key==='singularity')for(const c of grid)c.visit=.025+rng()*.235;
 return {dur,fx:key==='garden'?garden(grid,t,dur)+fireflies(grid,t,dur):singularityPro(grid,t,dur),ownGrid:false};
}

export function renderSVG(raw,options={}){
 const key=Object.hasOwn(THEMES,options.theme)?options.theme:'snake',t=THEMES[key],grid=normalizeData(raw,options.end),light=options.mode==='light',bg=options.bg||(light?'#f9fbfd':'#0b1018'),ink=options.ink||(light?'#293649':'#e8eef7'),muted=options.muted||(light?'#5b6879':'#8a9ab1');const username=String(options.username||'sample').slice(0,80),total=grid.reduce((n,c)=>n+c.count,0),active=grid.filter(c=>c.level).length;
 const monthStarts=grid.filter(c=>c.row===0&&(c.col===0||c.date.slice(5,7)!==grid[(c.col-1)*7]?.date.slice(5,7)));
 const labels=monthStarts.filter((c,i)=>!(i===0&&monthStarts[1]?.col<3)).map(c=>text(X+c.col*P,40,new Date(c.date+'T00:00:00Z').toLocaleString('en',{month:'short',timeZone:'UTC'}),11,muted)).join('');
 grid.motionSeed=String(options.seed??'default')+':'+username+':'+grid[0].date+':'+grid.map(c=>c.level).join('');
 const scene=makeScene(grid,key,t,options,light),dur=scene.dur,graph=scene.ownGrid?'':baseGrid(grid,t,dur,key,light),fx=scene.fx;
 const frame=options.frame!==false;
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-duration="${dur}" role="img" aria-labelledby="title description"><title id="title">${xml(t.name)} · ${xml(username)}</title><desc id="description">${xml(t.desc)} ${total} contributions on ${active} active days. Animated calendar.</desc><defs><clipPath id="frame"><rect width="${W-2}" height="${H-2}" x="1" y="1" rx="12"/></clipPath><clipPath id="calendarClip"><rect x="${X-10}" y="${Y-5}" width="${COLS*P+14}" height="${ROWS*P+10}"/></clipPath></defs><g clip-path="url(#frame)"><rect width="${W}" height="${H}" rx="12" fill="${bg}"/>${frame?`<rect x=".5" y=".5" width="${W-1}" height="${H-1}" rx="12" fill="none" stroke="${light?'#d7dfe9':'#263344'}"/>`:''}${text(X,23,t.name.toUpperCase(),13,ink,'font-weight="bold" letter-spacing="1.3"')}${text(W-X,23,`${username} / ${total.toLocaleString('en-US')} contributions`,10,muted,'text-anchor="end"')}${labels}${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((s,i)=>text(14,Y+i*P+10,s,11,muted,'text-anchor="middle"')).join('')}<g opacity="${['garden','singularity'].includes(key)?'.36':'1'}">${graph}</g><g>${fx}</g>${text(X,207,`${active} active days · ${t.tag}`,10,muted)}${text(W-X-78,207,'Less',9,muted,'text-anchor="end"')}${t.palette.map((color,i)=>rect(W-X-70+i*13,197,10,10,light&&i===0?'#e4e9ee':color,'rx="2"')).join('')}${text(W-X,207,'More',9,muted,'text-anchor="start"')}</g></svg>`;
}
