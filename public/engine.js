(function(root,factory){const v=factory();if(typeof module!=='undefined'&&module.exports)module.exports=v;else root.Game=v;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const T=64,C=30,R=20,W=T*C,H=T*R,DURATION=720,PARTS=3,MAX=10;
const grid=Array.from({length:R},(_,y)=>Array.from({length:C},(_,x)=>+(x===0||y===0||x===C-1||y===R-1)));
function wallX(x,a,b,gaps=[]){for(let y=a;y<=b;y++)if(!gaps.includes(y))grid[y][x]=1}
function wallY(y,a,b,gaps=[]){for(let x=a;x<=b;x++)if(!gaps.includes(x))grid[y][x]=1}
wallX(8,1,18,[4,5,11,12,16,17]);wallX(21,1,18,[3,4,9,10,15,16]);
wallY(7,1,7,[3,4]);wallY(13,1,7,[5,6]);wallY(6,9,20,[13,14,18,19]);wallY(14,9,20,[11,12,17,18]);wallY(7,22,28,[24,25]);wallY(13,22,28,[26,27]);
wallX(14,1,5,[3,4]);wallX(15,15,18,[16,17]);
for(const [x,y] of [[11,10],[18,10],[11,11],[18,11],[3,9],[26,10],[4,16],[25,3]])grid[y][x]=1;
const rooms=[{x:4,y:3,name:'VESTRY'},{x:4,y:10,name:'SCRIPTORIUM'},{x:4,y:17,name:'OSSUARY'},{x:11,y:3,name:'RELIQUARY'},{x:18,y:3,name:'BELL TOWER'},{x:15,y:9,name:'NAVE'},{x:15,y:12,name:'SANCTUARY'},{x:11,y:17,name:'CRYPT'},{x:18,y:17,name:'CLOISTER'},{x:25,y:5,name:'CHAPEL'},{x:25,y:11,name:'REFECTORY'},{x:25,y:17,name:'CATACOMBS'}];
const spots=[[3,3],[6,5],[2,11],[6,17],[11,2],[13,5],[18,2],[19,5],[10,9],[19,12],[12,17],[18,18],[24,3],[27,5],[23,11],[27,16],[24,18]].map(([x,y])=>({x:(x+.5)*T,y:(y+.5)*T}));
const altar={x:15.5*T,y:11.5*T};
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function tile(x,y){return grid[Math.floor(y/T)]?.[Math.floor(x/T)]!==0}
function free(x,y,r=14){return !tile(x-r,y-r)&&!tile(x+r,y-r)&&!tile(x-r,y+r)&&!tile(x+r,y+r)}
function los(a,b){const d=dist(a,b),n=Math.ceil(d/12);for(let i=1;i<n;i++)if(tile(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n))return false;return true}
function move(p,dx,dy){let n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/9));for(let i=0;i<n;i++){if(free(p.x+dx/n,p.y))p.x+=dx/n;if(free(p.x,p.y+dy/n))p.y+=dy/n}}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function note(g,text,type='normal'){g.events.unshift({id:++g.eventId,text,type,t:g.remaining});g.events=g.events.slice(0,7)}
function player(id,name,bot=false){return {id,name,bot,x:0,y:0,alive:true,killer:false,angle:0,stamina:100,attackCd:0,dashCd:0,dashTime:0,attackFx:0,crucifix:false,input:{},lastSeq:-1,ai:{},moving:false}}
function create(code='LOCAL'){return {code,players:[],phase:'lobby',remaining:DURATION,revealed:false,keys:[],found:0,crucifix:{...altar,available:false,holder:null},events:[],eventId:0,dead:[],winner:null,reason:'',host:null}}
function addPlayer(g,id,name,bot=false){if(g.phase!=='lobby'||g.players.length>=MAX)return null;const p=player(id,name,bot);g.players.push(p);if(!g.host&&!bot)g.host=id;return p}
const botNames=['Ash','Morgan','Rune','Wren','Sable','Vale','Rowan','Onyx','Hollow'];
function fillBots(g,count){for(let i=0;g.players.length<count&&g.players.length<MAX;i++)addPlayer(g,'bot-'+i,botNames[i%botNames.length],true)}
function start(g,forced=null){if(g.phase!=='lobby'||g.players.length<2)return false;const k=forced?g.players.find(p=>p.id===forced):null;const killer=k||g.players[Math.floor(Math.random()*g.players.length)];const spawn=shuffle(spots);g.players.forEach((p,i)=>{Object.assign(p,player(p.id,p.name,p.bot),spawn[i],{killer:p===killer})});g.phase='playing';g.remaining=DURATION;g.revealed=false;g.found=0;g.keys=shuffle(spots).filter(s=>dist(s,altar)>200).slice(0,PARTS).map((s,i)=>({...s,id:i,taken:false}));g.crucifix={...altar,available:false,holder:null};g.events=[];g.dead=[];g.winner=null;g.reason='';note(g,'The gates are sealed. Trust no one.');return true}
function setInput(p,i,seq){if(!p||!Number.isSafeInteger(seq)||seq<=p.lastSeq)return; p.lastSeq=seq; p.input={x:clamp(Number(i.x)||0,-1,1),y:clamp(Number(i.y)||0,-1,1),angle:Number.isFinite(i.angle)?i.angle:0,sprint:!!i.sprint,attack:!!i.attack,dash:!!i.dash,interact:!!i.interact}}
function end(g,winner,reason){g.phase='ended';g.winner=winner;g.reason=reason;note(g,reason,winner==='killer'?'danger':'success')}
function eliminate(g,p,k){p.alive=false;p.moving=false;g.dead.push({x:p.x,y:p.y,name:p.name});if(p.crucifix){p.crucifix=false;g.crucifix.holder=null;g.crucifix.available=true;g.crucifix.x=p.x;g.crucifix.y=p.y;note(g,'The crucifix has been dropped.','gold')}
if(!g.revealed){g.revealed=true;note(g,'The killer has been revealed: '+k.name+'!','danger')}else note(g,p.name+' has fallen.','danger');
if(!g.players.some(a=>a.alive&&!a.killer))end(g,'killer','No survivors remain.')}
function interact(g,p){if(p.killer)return;
for(const k of g.keys)if(!k.taken&&dist(p,k)<55&&los(p,k)){k.taken=true;g.found++;note(g,p.name+' recovered a key fragment ('+g.found+'/'+PARTS+').','gold');if(g.found===PARTS){g.crucifix.available=true;note(g,'The crucifix is unlocked in the sanctuary.','gold')}return}
if(g.crucifix.available&&!g.crucifix.holder&&dist(p,g.crucifix)<65&&los(p,g.crucifix)){p.crucifix=true;g.crucifix.holder=p.id;g.crucifix.available=false;note(g,p.name+' holds the crucifix.','gold')}}
function attack(g,p){if(p.attackCd>0)return;if(p.killer){p.attackCd=1.35;p.attackFx=.28;const hits=g.players.filter(q=>q.alive&&!q.killer&&dist(p,q)<98&&los(p,q)).filter(q=>Math.abs(Math.atan2(Math.sin(Math.atan2(q.y-p.y,q.x-p.x)-p.angle),Math.cos(Math.atan2(q.y-p.y,q.x-p.x)-p.angle)))<1.10).sort((a,b)=>dist(p,a)-dist(p,b));if(hits[0])eliminate(g,hits[0],p)}
else if(p.crucifix&&g.revealed){p.attackCd=2;p.attackFx=.42;const k=g.players.find(q=>q.killer&&q.alive);if(k&&dist(p,k)<135&&los(p,k)){k.alive=false;end(g,'survivors',p.name+' banished the killer with the crucifix.')}}
}
function route(a,b){const sx=Math.floor(a.x/T),sy=Math.floor(a.y/T),tx=Math.floor(b.x/T),ty=Math.floor(b.y/T),s=sy*C+sx,t=ty*C+tx;if(s===t)return [b];const q=[s],prev=new Int16Array(C*R).fill(-1);prev[s]=s;for(let i=0;i<q.length;i++){let c=q[i],x=c%C,y=Math.floor(c/C);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){let nx=x+dx,ny=y+dy,n=ny*C+nx;if(grid[ny]?.[nx]!==0||prev[n]!==-1)continue;prev[n]=c;q.push(n);if(n===t){const r=[b];let v=t;while(prev[v]!==s&&v!==s){v=prev[v];r.push({x:(v%C+.5)*T,y:(Math.floor(v/C)+.5)*T})}return r.reverse()}}}return [b]}
function botInput(g,p,dt){const ai=p.ai;ai.wait=(ai.wait||0)-dt; const k=g.players.find(q=>q.killer&&q.alive);let target=null,attackNow=false,dash=false,run=false;let nearby=g.players.filter(q=>q.alive&&!q.killer&&q!==p).sort((a,b)=>dist(p,a)-dist(p,b));if(p.killer){target=nearby[0];if(target){attackNow=dist(p,target)<87&&los(p,target);dash=g.revealed&&dist(p,target)>95&&dist(p,target)<225&&los(p,target);run=g.revealed&&dist(p,target)>105}}
else if(p.crucifix&&g.revealed&&k){target=k;attackNow=dist(p,k)<125&&los(p,k);run=true}
else if(g.revealed&&k&&dist(p,k)<235&&los(p,k)){target=spots.filter(s=>dist(s,k)>dist(p,k)+200).sort((a,b)=>dist(p,a)-dist(p,b))[0];run=true}
else {if(ai.wait<=0||!ai.target||dist(p,ai.target)<45||(ai.target.taken)){const options=g.keys.filter(f=>!f.taken);if(g.crucifix.available&&!g.crucifix.holder&&g.revealed&&Math.random()<.7)ai.target=g.crucifix;else if(options.length&&Math.random()<.4)ai.target=options[Math.floor(Math.random()*options.length)];else ai.target=spots[Math.floor(Math.random()*spots.length)];ai.wait=4+Math.random()*5}target=ai.target}
target=target||p;const direct=los(p,target);ai.pathWait=(ai.pathWait||0)-dt;if(!direct&&(ai.pathWait<=0||!ai.path||!ai.path.length)){ai.path=route(p,target);ai.pathWait=.65+Math.random()*.25}
while(ai.path?.length&&dist(p,ai.path[0])<19)ai.path.shift();const waypoint=direct?target:(ai.path?.[0]||target);const d=dist(p,waypoint);let angle=Math.atan2(waypoint.y-p.y,waypoint.x-p.x);if(attackNow||dash)angle=Math.atan2(target.y-p.y,target.x-p.x);
return {x:d>15?(waypoint.x-p.x)/d:0,y:d>15?(waypoint.y-p.y)/d:0,angle,sprint:run,attack:attackNow,dash,interact:!p.killer&&(g.keys.some(f=>!f.taken&&dist(p,f)<50)||(g.crucifix.available&&dist(p,g.crucifix)<60))}}
function tick(g,dt){if(g.phase!=='playing')return;dt=clamp(dt,0,.1);g.remaining=Math.max(0,g.remaining-dt);if(g.remaining<=0){end(g,'survivors','Dawn has arrived. The survivors win.');return}
for(const p of g.players){if(!p.alive||g.phase!=='playing')continue;const i=p.bot?botInput(g,p,dt):p.input;p.attackCd=Math.max(0,p.attackCd-dt);p.dashCd=Math.max(0,p.dashCd-dt);p.attackFx=Math.max(0,p.attackFx-dt);p.dashTime=Math.max(0,p.dashTime-dt);p.angle=Number.isFinite(i.angle)?i.angle:p.angle;
if(i.dash&&p.killer&&g.revealed&&p.dashCd<=0){p.dashCd=6;p.dashTime=.24;p.dashAngle=p.angle}
let x=i.x||0,y=i.y||0,len=Math.hypot(x,y);if(len>1){x/=len;y/=len}let sprint=i.sprint&&len>.1&&p.stamina>2;let speed=sprint?220:151;if(p.killer&&g.revealed)speed+=12;if(sprint)p.stamina=Math.max(0,p.stamina-dt*27);else p.stamina=Math.min(100,p.stamina+dt*17);
if(p.dashTime>0){x=Math.cos(p.dashAngle);y=Math.sin(p.dashAngle);speed=700}p.moving=Math.hypot(x,y)>.1;move(p,x*speed*dt,y*speed*dt);if(i.interact)interact(g,p);if(i.attack)attack(g,p);if(!p.bot){i.attack=false;i.dash=false;i.interact=false}}
}
function reset(g){const humans=g.players.filter(p=>!p.bot);Object.assign(g,create(g.code));for(const p of humans)addPlayer(g,p.id,p.name);return g}
function snapshot(g,id){const me=g.players.find(p=>p.id===id);return {code:g.code,phase:g.phase,remaining:g.remaining,revealed:g.revealed,found:g.found,keys:g.keys.filter(k=>!k.taken),crucifix:{...g.crucifix},events:g.events,dead:g.dead,winner:g.winner,reason:g.reason,host:g.host,me:id,role:g.phase==='lobby'?null:me?.killer?'killer':'survivor',players:g.players.map(p=>({id:p.id,name:p.name,bot:p.bot,x:p.x,y:p.y,alive:p.alive,angle:p.angle,crucifix:p.crucifix,moving:p.moving,attackFx:(!p.killer||g.revealed||p.id===id)?p.attackFx:0,dashTime:p.dashTime,killer:g.revealed||g.phase==='ended'||p.id===id?p.killer:false,...(p.id===id?{stamina:p.stamina,attackCd:p.attackCd,dashCd:p.dashCd}:{})}))}}
return {T,C,R,W,H,DURATION,PARTS,MAX,grid,rooms,altar,dist,los,free,create,addPlayer,fillBots,start,tick,setInput,snapshot,reset,end};
});
