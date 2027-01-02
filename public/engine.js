(function(root,factory){const v=factory();if(typeof module!=='undefined'&&module.exports)module.exports=v;else root.Game=v;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
// CRUCIFIX v0.12.0 — private pre-round role selection.
const T=64,C=75,R=48,W=T*C,H=T*R,DURATION=720,PARTS=10,MAX=10;
const COLLECT_TIME=5,HINT_INTERVAL=180,HINT_DURATION=20;
const DOOR_HOLD=1,DOOR_REACH=56,DOOR_THICKNESS=12;
const SELECTION_DURATION=5,ROLE_REVEAL_DURATION=2;
const WALK_SPEED=151,SURVIVOR_SPRINT=245,KILLER_SPRINT=205;
const SURVIVOR_DRAIN=20,KILLER_DRAIN=12,STAMINA_REGEN=17,EXHAUSTION_RESET=25;
const DASH_COOLDOWN=6,DASH_DURATION=.23,DASH_SPEED=560,DASH_RECOVERY=.32;
const HUNT_DURATION=6,FINAL_HUNT_WINDOW=300,FINAL_HUNT_INTERVAL=30,FINAL_HUNT_DURATION=5;
const THROW_SPEED=440,THROW_RANGE=480,THROW_HIT_RADIUS=21;
const SURVIVOR_HEALTH=2,HIT_PROTECTION=3;
const SCYTHE_RANGE=65,SCYTHE_COOLDOWN=2,INJURY_BOOST_DURATION=2,INJURY_BOOST_MULTIPLIER=1.25,INJURY_STAMINA=40;
const grid=Array.from({length:R},(_,y)=>Array.from({length:C},(_,x)=>+(x===0||y===0||x===C-1||y===R-1)));
function wallX(x,a,b,gaps=[]){for(let y=a;y<=b;y++)if(!gaps.includes(y))grid[y][x]=1}
function wallY(y,a,b,gaps=[]){for(let x=a;x<=b;x++)if(!gaps.includes(x))grid[y][x]=1}

// Seven wings with cross-connections, a central nave, and irregular chambers.
wallX(10,1,46,[3,4,12,13,22,23,34,35,43,44]);
wallX(20,1,46,[5,6,10,11,25,26,32,33,45,46]);
wallX(30,1,46,[2,3,14,15,20,21,36,37,42,43]);
wallX(44,1,46,[5,6,11,12,25,26,32,33,44,45]);
wallX(55,1,46,[3,4,14,15,22,23,35,36,42,43]);
wallX(65,1,46,[5,6,11,12,26,27,32,33,45,46]);
wallY(8,1,73,[3,4,14,15,24,25,36,37,49,50,59,60,69,70]);
wallY(17,1,73,[6,7,12,13,23,24,31,32,33,34,35,36,37,38,39,40,41,42,43,48,49,57,58,70,71]);
wallY(29,1,73,[4,5,16,17,25,26,36,37,50,51,60,61,68,69]);
wallY(39,1,73,[6,7,13,14,23,24,37,38,47,48,61,62,70,71]);

wallX(5,1,6,[3,4]);         wallY(4,12,18,[15,16]);
wallX(25,1,6,[3,4]);        wallY(4,32,42,[36,37]);
wallX(49,1,6,[3,4]);        wallY(4,57,63,[59,60]);
wallX(69,2,6,[4,5]);        wallY(12,1,7,[3,4]);
wallX(15,9,15,[11,12]);     wallY(12,22,28,[24,25]);
wallY(12,46,53,[49,50]);    wallX(60,9,15,[12,13]);
wallY(12,67,73,[69,70]);    wallX(5,19,27,[22,23]);
wallY(23,12,18,[15,16]);    wallX(25,19,27,[22,23]);
wallX(49,19,27,[22,23]);    wallY(23,57,63,[59,60]);
wallX(69,19,27,[23,24]);    wallY(34,2,8,[4,5]);
wallX(15,31,37,[34,35]);    wallY(34,22,28,[24,25]);
wallY(34,32,42,[36,37]);    wallX(49,31,37,[34,35]);
wallY(34,57,63,[60,61]);    wallX(69,31,37,[34,35]);
wallX(5,41,46,[43,44]);     wallY(43,12,18,[15,16]);
wallX(25,41,46,[43,44]);    wallY(43,32,42,[37,38]);
wallY(43,46,53,[49,50]);    wallX(60,41,46,[43,44]);
wallY(43,67,73,[69,70]);

for(const [x,y] of [
 [33,11],[41,11],[33,14],[41,14],[33,20],[41,20],[33,26],[41,26],
 [3,15],[7,15],[13,19],[18,26],[22,31],[28,37],
 [46,10],[53,15],[57,19],[63,26],[67,10],[72,15],
 [3,31],[7,37],[12,36],[18,31],[46,31],[53,37],[57,31],[63,37],
 [3,41],[7,45],[22,41],[28,45],[46,41],[53,45],[67,41],[72,45]
]) grid[y][x]=1;

// Only existing two-tile wall openings are used. The base grid never mutates:
// every game room owns its own compact array of closed/open flags.
const doorDefs=Object.freeze([
    ...[[10,3],[10,22],[10,43],[20,5],[20,25],[20,45],
        [30,2],[30,20],[30,42],[44,5],[44,25],[44,44],
        [55,3],[55,22],[55,42],[65,5],[65,26],[65,45]].map(([x,y])=>({x,y,axis:'v'})),
    ...[[3,8],[24,8],[49,8],[12,17],[48,17],[70,17],
        [4,29],[25,29],[60,29],[6,39],[37,39],[61,39]].map(([x,y])=>({x,y,axis:'h'}))
].filter(({x,y,axis})=>axis==='v'?
    grid[y]?.[x]===0&&grid[y+1]?.[x]===0&&grid[y-1]?.[x]===1&&grid[y+2]?.[x]===1:
    grid[y]?.[x]===0&&grid[y]?.[x+1]===0&&grid[y]?.[x-1]===1&&grid[y]?.[x+2]===1
).map(({x,y,axis},id)=>Object.freeze({
    id,axis,x:(x+(axis==='v'?.5:1))*T,y:(y+(axis==='v'?1:.5))*T,
    w:axis==='v'?DOOR_THICKNESS:2*T,h:axis==='v'?2*T:DOOR_THICKNESS
})));
function newDoors(){return doorDefs.map(()=>0)}

const roomNames=[
 ['VESTRY','SCRIPTORIUM','BELL TOWER','WATCH TOWER','OBSERVATORY','GATEHOUSE','ARMOURY'],
 ['OSSUARY','ARCHIVE','CANDLE HALL','NAVE','SACRISTY','REFECTORY','KITCHEN'],
 ['CATACOMBS','RELIQUARY','CONFESSIONAL','SANCTUARY','CHAPEL','INFIRMARY','HERBARIUM'],
 ['CRYPT','CANDLE WORKS','STONE WORKS','CLOISTER','CELLAR','PANTRY','GARDEN'],
 ['TOMB GALLERY','OLD LIBRARY','PRAYER HALL','VIGIL CHAMBER','WINE VAULT','WELL HOUSE','RUINED COURT']
];
const rooms=roomNames.flatMap((row,ry)=>row.map((name,cx)=>({
    x:[5,15,25,37,49,60,69][cx],y:[4,12,23,34,43][ry],name
})));
const altar={x:37.5*T,y:23.5*T};
const point=(x,y)=>({x:(x+.5)*T,y:(y+.5)*T});
const keyZones=rooms.map(r=>({
    x:r.x,y:r.y,
    sites:[[-2,-2],[2,-2],[-2,2],[2,2],[-3,0],[3,0],[0,-3],[0,3]]
        .map(([dx,dy])=>[r.x+dx,r.y+dy])
        .filter(([x,y])=>grid[y]?.[x]===0)
        .map(([x,y])=>point(x,y))
        .filter(p=>Math.hypot(p.x-altar.x,p.y-altar.y)>200&&!doorDefs.some(d=>overlapsDoor(p.x,p.y,14,d)))
})).filter(z=>z.sites.length);
const spots=keyZones.flatMap(z=>z.sites);
function pickKeySpots(occupied=[]){
    const used=new Set(occupied.map(p=>p.x+':'+p.y));
    const zones=keyZones.map(z=>({
        ...z,sites:z.sites.filter(p=>!used.has(p.x+':'+p.y))
    })).filter(z=>z.sites.length);
    const chosen=[];
    for(const left of [true,false])for(const top of [true,false]){
        const candidates=zones.filter(z=>
            (left?z.x<30:z.x>44)&&(top?z.y<17:z.y>29));
        chosen.push(...shuffle(candidates).slice(0,2));
    }
    chosen.push(...shuffle(zones.filter(z=>!chosen.includes(z)))
        .slice(0,PARTS-chosen.length));
    return shuffle(chosen).map(z=>shuffle(z.sites)[0]);
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function tile(x,y){return grid[Math.floor(y/T)]?.[Math.floor(x/T)]!==0}
function overlapsDoor(x,y,r,d){return Math.abs(x-d.x)<d.w/2+r&&Math.abs(y-d.y)<d.h/2+r}
function free(x,y,r=14,doors=null){
    if(tile(x-r,y-r)||tile(x+r,y-r)||tile(x-r,y+r)||tile(x+r,y+r))return false;
    return !doors||!doorDefs.some(d=>doors[d.id]&&overlapsDoor(x,y,r,d));
}
// Exact segment/rectangle intersection: a thin door cannot be skipped by ray steps.
function doorRayTime(a,b,d,pad=0){
    let lo=0,hi=1;
    for(const [k,size] of [['x',d.w],['y',d.h]]){
        const min=d[k]-size/2-pad,max=d[k]+size/2+pad,delta=b[k]-a[k];
        if(Math.abs(delta)<1e-9){if(a[k]<min||a[k]>max)return Infinity;continue}
        const t1=(min-a[k])/delta,t2=(max-a[k])/delta;
        lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
        if(lo>hi)return Infinity;
    }
    return lo;
}
function blockingDoor(a,b,doors,ignore=null,pad=0){
    if(!doors)return null;
    let best=null,first=Infinity;
    for(const d of doorDefs){
        if(!doors[d.id]||d.id===ignore)continue;
        if(Math.max(a.x,b.x)<d.x-d.w/2-pad||Math.min(a.x,b.x)>d.x+d.w/2+pad||
           Math.max(a.y,b.y)<d.y-d.h/2-pad||Math.min(a.y,b.y)>d.y+d.h/2+pad)continue;
        const t=doorRayTime(a,b,d,pad);
        if(t<first){best=d;first=t}
    }
    return best;
}
function los(a,b,doors=null,ignore=null){
    if(blockingDoor(a,b,doors,ignore))return false;
    const d=dist(a,b),n=Math.ceil(d/12);
    for(let i=1;i<n;i++)if(tile(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n))return false;
    return true;
}
function move(p,dx,dy,doors){let n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/9));for(let i=0;i<n;i++){if(free(p.x+dx/n,p.y,14,doors))p.x+=dx/n;if(free(p.x,p.y+dy/n,14,doors))p.y+=dy/n}}
function doorPoint(p,d){return {x:clamp(p.x,d.x-d.w/2,d.x+d.w/2),y:clamp(p.y,d.y-d.h/2,d.y+d.h/2)}}
function doorTarget(p,doors,preferred=null){
    if(!p?.alive||!doors)return null;
    let best=null,nearest=DOOR_REACH+1e-8;
    for(const d of doorDefs){
        if(preferred!==null&&d.id!==preferred)continue;
        if(Math.abs(p.x-d.x)>d.w/2+DOOR_REACH||Math.abs(p.y-d.y)>d.h/2+DOOR_REACH)continue;
        const q=doorPoint(p,d),gap=dist(p,q);
        if(gap<nearest&&los(p,q,doors,d.id)){best=d;nearest=gap}
    }
    return best;
}
function canCloseDoor(g,d){
    if(g.players.some(p=>p.alive&&overlapsDoor(p.x,p.y,15,d)))return false;
    const c=g.crucifix;
    return !(c&&(c.available||c.flight)&&overlapsDoor(c.x,c.y,9,d));
}
function resetDoorHold(p){p.doorId=null;p.doorTime=0;p.doorExpected=0}
function nearRelic(g,p){
    return !p.killer&&g.crucifix.available&&!g.crucifix.holder&&
        dist(p,g.crucifix)<65&&los(p,g.crucifix,g.doors);
}
function availableDoor(g,p,preferred=null){
    if(!p?.alive||nearRelic(g,p)||(!p.killer&&nearFragment(g,p)))return null;
    return doorTarget(p,g.doors,preferred);
}
function useDoor(g,p,input,dt){
    if(!input.holdCollect){resetDoorHold(p);p.doorLatch=false;return}
    if(p.doorLatch||!p.alive||p.moving||Math.hypot(input.x||0,input.y||0)>.001||p.dashTime>0){
        resetDoorHold(p);return;
    }
    const d=availableDoor(g,p,p.bot&&Number.isInteger(input.botDoor)?input.botDoor:null);
    if(!d){resetDoorHold(p);return}
    const closed=g.doors[d.id];
    // Bots only open blocked routes; humans can open or close any nearby door.
    if(p.bot&&!closed){resetDoorHold(p);return}
    if(p.doorId===d.id&&p.doorExpected!==closed){resetDoorHold(p);p.doorLatch=true;return}
    if(!closed&&!canCloseDoor(g,d)){resetDoorHold(p);return}
    if(p.doorId!==d.id){resetDoorHold(p);p.doorId=d.id;p.doorExpected=closed}
    p.doorTime+=dt;
    if(p.doorTime+1e-8<DOOR_HOLD)return;
    g.doors[d.id]=closed?0:1;
    resetDoorHold(p);p.doorLatch=true;
    // Concurrent users cannot immediately undo a completed interaction.
    for(const q of g.players)if(q!==p&&q.doorId===d.id){resetDoorHold(q);q.doorLatch=true}
}
function doorAction(g,p){
    if(g.phase!=='playing'||!p?.alive)return null;
    const d=availableDoor(g,p);
    if(!d)return null;
    return {id:d.id,closed:!!g.doors[d.id],blocked:!g.doors[d.id]&&!canCloseDoor(g,d),
        elapsed:p.doorId===d.id?p.doorTime:0,required:DOOR_HOLD,latched:!!p.doorLatch};
}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function note(g,text,type='normal'){g.events.unshift({id:++g.eventId,text,type,t:g.remaining});g.events=g.events.slice(0,7)}
function player(id,name,bot=false){return {id,name,bot,x:0,y:0,alive:true,killer:false,health:SURVIVOR_HEALTH,protectedFor:0,angle:0,stamina:100,attackCd:0,dashCd:0,dashTime:0,dashRecover:0,dashAngle:0,exhausted:false,attackFx:0,crucifix:false,input:{},lastSeq:-1,ai:{},moving:false,collectId:null,collectTime:0,doorId:null,doorTime:0,doorExpected:0,doorLatch:false}}
function create(code='LOCAL'){return {code,players:[],phase:'lobby',selectionRemaining:0,selectionDuration:0,remaining:DURATION,revealed:false,keys:[],found:0,crucifix:{...altar,available:false,holder:null,flight:null},huntUntil:null,doors:newDoors(),events:[],eventId:0,dead:[],winner:null,reason:'',host:null}}
function addPlayer(g,id,name,bot=false){if(g.phase!=='lobby'||g.players.length>=MAX)return null;const p=player(id,name,bot);g.players.push(p);if(!g.host&&!bot)g.host=id;return p}
const botNames=['Ash','Morgan','Rune','Wren','Sable','Vale','Rowan','Onyx','Hollow'];
function fillBots(g,count){for(let i=0;g.players.length<count&&g.players.length<MAX;i++)addPlayer(g,'bot-'+i,botNames[i%botNames.length],true)}
function start(g,forced=null,selectionDuration=0){
    if(g.phase!=='lobby'||g.players.length<2)return false;
    const k=forced?g.players.find(p=>p.id===forced):null;
    const killer=k||g.players[Math.floor(Math.random()*g.players.length)];
    const spawn=shuffle(spots);
    g.players.forEach((p,i)=>{Object.assign(p,player(p.id,p.name,p.bot),spawn[i],{killer:p===killer})});
    g.selectionDuration=clamp(Number(selectionDuration)||0,0,SELECTION_DURATION);
    g.selectionRemaining=g.selectionDuration;
    g.phase=g.selectionDuration>0?'selecting':'playing';
    g.remaining=DURATION;g.revealed=false;g.found=0;
    g.keys=pickKeySpots(spawn.slice(0,g.players.length)).map((s,i)=>({...s,id:i,taken:false}));
    g.crucifix={...altar,available:false,holder:null,flight:null};g.huntUntil=null;g.doors=newDoors();
    g.events=[];g.dead=[];g.winner=null;g.reason='';
    if(g.phase==='playing')note(g,'The gates are sealed. Trust no one.');
    return true;
}
function setInput(p,i,seq){if(!p||!Number.isSafeInteger(seq)||seq<=p.lastSeq)return; p.lastSeq=seq;if(i.holdCollect!==true){resetDoorHold(p);p.doorLatch=false} p.input={x:clamp(Number(i.x)||0,-1,1),y:clamp(Number(i.y)||0,-1,1),angle:Number.isFinite(i.angle)?i.angle:0,sprint:!!i.sprint,attack:!!i.attack,dash:!!i.dash,interact:!!i.interact,holdCollect:i.holdCollect===true}}
function end(g,winner,reason){g.phase='ended';g.winner=winner;g.reason=reason;note(g,reason,winner==='killer'?'danger':'success')}
function eliminate(g,p,k){p.alive=false;p.health=0;p.protectedFor=0;p.moving=false;resetCollection(p);resetDoorHold(p);g.dead.push({x:p.x,y:p.y,name:p.name});if(p.crucifix){p.crucifix=false;g.crucifix.holder=null;g.crucifix.available=true;g.crucifix.x=p.x;g.crucifix.y=p.y;note(g,'The crucifix has been dropped.','gold')}
if(!g.revealed){g.revealed=true;note(g,'The killer has been revealed: '+k.name+'!','danger')}else note(g,p.name+' has fallen.','danger');
if(!g.players.some(a=>a.alive&&!a.killer))end(g,'killer','No survivors remain.');
else g.huntUntil=Math.max(0,g.remaining-HUNT_DURATION)}
// Only the authoritative simulation can deal damage or grant protection.
function strikeSurvivor(g,p,k){
    if(!p.alive||p.killer||p.protectedFor>0)return;
    p.health=Math.max(0,p.health-1);
    if(p.health===0){eliminate(g,p,k);return}
    p.protectedFor=HIT_PROTECTION;
    p.stamina=Math.min(100,p.stamina+INJURY_STAMINA);
    if(p.stamina>=EXHAUSTION_RESET)p.exhausted=false;
    note(g,'A survivor was injured.','danger');
}
function nearFragment(g,p){
    return g.keys.find(k=>!k.taken&&dist(p,k)<55&&los(p,k,g.doors));
}
function resetCollection(p){p.collectId=null;p.collectTime=0}
function collectFragment(g,p,input,dt){
    if(!p.alive||p.killer||!input.holdCollect||p.moving||Math.hypot(input.x||0,input.y||0)>.001){
        resetCollection(p);return;
    }
    const key=nearFragment(g,p);
    if(!key){resetCollection(p);return}
    if(p.collectId!==key.id){p.collectId=key.id;p.collectTime=0}
    p.collectTime+=dt;
    if(p.collectTime+1e-8<COLLECT_TIME)return;
    key.taken=true;
    resetCollection(p);
    g.found++;
    note(g,p.name+' recovered a key fragment ('+g.found+'/'+PARTS+').','gold');
    if(g.found===PARTS){
        g.crucifix.available=true;
        note(g,'The crucifix is unlocked in the sanctuary.','gold');
    }
}
function interact(g,p){
    if(p.killer)return;
    if(nearRelic(g,p)){
        p.crucifix=true;g.crucifix.holder=p.id;g.crucifix.available=false;
        note(g,p.name+' holds the crucifix.','gold');
    }
}
function keySignal(g,p,remaining){
    if(g.phase!=='playing'||!p?.alive||p.killer||!remaining.length)return null;
    const elapsed=clamp(DURATION-g.remaining,0,DURATION);
    const pulse=Math.floor((elapsed+1e-8)/HINT_INTERVAL);
    const active=pulse>=1&&pulse*HINT_INTERVAL<DURATION
        ? Math.max(0,HINT_DURATION-(elapsed-pulse*HINT_INTERVAL)):0;
    const next=(pulse+1)*HINT_INTERVAL;
    return {
        seconds:active>1e-8?Math.min(HINT_DURATION,active):0,
        next:next<DURATION?Math.max(0,next-elapsed):null,
        sites:active>1e-8?remaining.map(k=>({id:k.id,x:k.x,y:k.y})):[]
    };
}
function hunterSignal(g,p){
    if(g.phase!=='playing'||!p?.alive||!p.killer||g.remaining<=0)return null;
    // The existing post-elimination signal remains independent.
    const killSeconds=g.huntUntil===null?0:
        clamp(g.remaining-g.huntUntil,0,HUNT_DURATION);
    let periodicSeconds=0;
    // Use the authoritative countdown: first pulse at 5:00, last at 0:30.
    // No additional timers, messages, or persistent state are required.
    if(g.remaining<=FINAL_HUNT_WINDOW+1e-8){
        const elapsed=Math.max(0,FINAL_HUNT_WINDOW-g.remaining);
        const pulse=Math.floor((elapsed+1e-8)/FINAL_HUNT_INTERVAL);
        if(pulse*FINAL_HUNT_INTERVAL<FINAL_HUNT_WINDOW){
            const age=Math.max(0,elapsed-pulse*FINAL_HUNT_INTERVAL);
            const left=FINAL_HUNT_DURATION-age;
            if(left>1e-8)periodicSeconds=Math.min(left,g.remaining);
        }
    }
    const seconds=Math.max(killSeconds,periodicSeconds);
    if(seconds<=1e-8)return null;
    return {
        seconds,killSeconds,periodicSeconds,
        sites:g.players.filter(q=>q.alive&&!q.killer).map(q=>({id:q.id,x:q.x,y:q.y}))
    };
}
function throwCrucifix(g,p){
    if(!p.crucifix||!g.revealed||g.crucifix.holder!==p.id||g.crucifix.flight)return;
    const c=g.crucifix;
    p.attackCd=.8;p.crucifix=false;
    c.holder=null;c.available=false;c.x=p.x;c.y=p.y;
    c.flight={angle:p.angle,remaining:THROW_RANGE,thrower:p.id,name:p.name};
    note(g,p.name+' threw the crucifix.','gold');
}
function landCrucifix(g){
    g.crucifix.flight=null;g.crucifix.holder=null;g.crucifix.available=true;
    note(g,'The crucifix missed. Recover it from the ground.','gold');
}
function advanceCrucifix(g,dt){
    const c=g.crucifix,f=c.flight;
    if(!f||g.phase!=='playing')return;
    const travel=Math.min(f.remaining,THROW_SPEED*dt);
    if(!(travel>0)){landCrucifix(g);return}
    const steps=Math.max(1,Math.ceil(travel/5)),step=travel/steps;
    const killer=g.players.find(p=>p.killer&&p.alive);
    for(let i=0;i<steps;i++){
        const x=c.x+Math.cos(f.angle)*step,y=c.y+Math.sin(f.angle)*step;
        // The small projectile is stopped by walls and cannot tunnel through them.
        if(!free(x,y,7,g.doors)){landCrucifix(g);return}
        c.x=x;c.y=y;f.remaining-=step;
        if(killer&&g.revealed&&dist(c,killer)<=THROW_HIT_RADIUS&&los(c,killer,g.doors)){
            killer.alive=false;killer.health=0;killer.protectedFor=0;killer.moving=false;resetCollection(killer);
            c.flight=null;c.available=false;
            end(g,'survivors',f.name+' struck the killer with the thrown crucifix.');
            return;
        }
    }
    if(f.remaining<=1e-8)landCrucifix(g);
}
function attack(g,p){
    if(p.attackCd>0)return;
    if(p.killer){
        // A dash closes distance, but cannot be combined with an instant swing.
        if(p.dashTime>0||p.dashRecover>0)return;
        p.attackCd=SCYTHE_COOLDOWN;p.attackFx=.28;
        const hits=g.players.filter(q=>q.alive&&!q.killer&&q.protectedFor<=0&&dist(p,q)<SCYTHE_RANGE&&los(p,q,g.doors))
            .filter(q=>Math.abs(Math.atan2(Math.sin(Math.atan2(q.y-p.y,q.x-p.x)-p.angle),
                Math.cos(Math.atan2(q.y-p.y,q.x-p.x)-p.angle)))<1.10)
            .sort((a,b)=>dist(p,a)-dist(p,b));
        if(hits[0])strikeSurvivor(g,hits[0],p);
    }else if(p.crucifix)throwCrucifix(g,p);
}
// Shared by server simulation and local movement prediction.
function advanceMotion(p,i,dt,killer,revealed){
    p.angle=Number.isFinite(i.angle)?i.angle:0;
    p.dashCd=Math.max(0,(p.dashCd||0)-dt);
    p.dashTime=Math.max(0,(p.dashTime||0)-dt);
    p.dashRecover=Math.max(0,(p.dashRecover||0)-dt);
    const hunter=killer&&revealed;
    if(i.dash&&hunter&&p.dashCd<=0){
        p.dashCd=DASH_COOLDOWN;p.dashTime=DASH_DURATION;
        p.dashRecover=DASH_DURATION+DASH_RECOVERY;p.dashAngle=p.angle;
    }
    let x=Number(i.x)||0,y=Number(i.y)||0,len=Math.hypot(x,y);
    if(len>1){x/=len;y/=len}
    if(p.exhausted&&p.stamina>=EXHAUSTION_RESET)p.exhausted=false;
    let speed=WALK_SPEED;
    if(p.dashTime>0){
        x=Math.cos(p.dashAngle);y=Math.sin(p.dashAngle);speed=DASH_SPEED;
    }else{
        const sprint=i.sprint&&len>.1&&!p.exhausted&&p.stamina>0;
        if(sprint){
            speed=hunter?KILLER_SPRINT:SURVIVOR_SPRINT;
            p.stamina=Math.max(0,p.stamina-dt*(hunter?KILLER_DRAIN:SURVIVOR_DRAIN));
            if(p.stamina<=1e-8){p.stamina=0;p.exhausted=true}
        }else p.stamina=Math.min(100,p.stamina+dt*STAMINA_REGEN);
    }
    // The first two seconds of the three-second injury shield also grant speed.
    if(!killer&&p.protectedFor>HIT_PROTECTION-INJURY_BOOST_DURATION+1e-8)
        speed*=INJURY_BOOST_MULTIPLIER;
    p.moving=Math.hypot(x,y)>.1;
    return {dx:x*speed*dt,dy:y*speed*dt};
}
// Precompute walkable tile links for inexpensive bot searches on the larger map.
const routeLinks=Array.from({length:C*R},(_,i)=>{
    const x=i%C,y=Math.floor(i/C);
    return [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]
        .filter(([a,b])=>grid[b]?.[a]===0).map(([a,b])=>b*C+a);
});
function route(a,b){
    const s=Math.floor(a.y/T)*C+Math.floor(a.x/T),t=Math.floor(b.y/T)*C+Math.floor(b.x/T);
    if(s===t||!routeLinks[s]||!routeLinks[t])return [b];
    const q=new Int16Array(C*R),prev=new Int16Array(C*R).fill(-1);
    q[0]=s;prev[s]=s;let tail=1;
    for(let i=0;i<tail;i++){
        const c=q[i];
        for(const n of routeLinks[c]){
            if(prev[n]!==-1)continue;
            prev[n]=c;q[tail++]=n;
            if(n===t){
                const result=[b];
                let v=t;
                while(prev[v]!==s&&v!==s){
                    v=prev[v];
                    result.push({x:(v%C+.5)*T,y:(Math.floor(v/C)+.5)*T});
                }
                return result.reverse();
            }
        }
    }
    return [b];
}
function escapeTarget(p,k){
    const required=dist(p,k)+200;let best=null,bestDist=Infinity;
    for(const s of spots){
        if(dist(s,k)<=required)continue;
        const d=dist(s,p);
        if(d<bestDist){best=s;bestDist=d;}
    }
    return best;
}
function botInput(g,p,dt){const ai=p.ai;ai.wait=(ai.wait||0)-dt; const k=g.players.find(q=>q.killer&&q.alive);let target=null,attackNow=false,dash=false,run=false;let nearby=g.players.filter(q=>q.alive&&!q.killer&&q!==p).sort((a,b)=>dist(p,a)-dist(p,b));if(p.killer){target=nearby[0];if(target){attackNow=target.protectedFor<=0&&dist(p,target)<SCYTHE_RANGE-7&&los(p,target,g.doors);dash=g.revealed&&dist(p,target)>95&&dist(p,target)<225&&los(p,target,g.doors);run=g.revealed&&dist(p,target)>105}}
else if(p.crucifix&&g.revealed&&k){target=k;attackNow=dist(p,k)<THROW_RANGE*.78&&los(p,k,g.doors);run=!attackNow}
else if((g.revealed||p.protectedFor>0)&&k&&dist(p,k)<235&&los(p,k,g.doors)){target=escapeTarget(p,k);run=true}
else {
    const fragment=nearFragment(g,p);
    if(fragment)return {x:0,y:0,angle:Math.atan2(fragment.y-p.y,fragment.x-p.x),sprint:false,attack:false,dash:false,interact:false,holdCollect:true};
    const pursuingKey=g.keys.includes(ai.target)&&!ai.target.taken;
    const pursuingRelic=ai.target===g.crucifix&&g.crucifix.available;
    if(!ai.target||ai.target.taken||dist(p,ai.target)<45||
       (ai.wait<=0&&!pursuingKey&&!pursuingRelic)){
        const options=g.keys.filter(f=>!f.taken);
        if(g.crucifix.available&&!g.crucifix.holder&&g.revealed&&Math.random()<.7)ai.target=g.crucifix;
        else if(options.length&&Math.random()<.65){
            const nearby=options.sort((a,b)=>dist(p,a)-dist(p,b)).slice(0,3);
            ai.target=nearby[Math.floor(Math.random()*nearby.length)];
        }else ai.target=spots[Math.floor(Math.random()*spots.length)];
        ai.wait=4+Math.random()*5;
    }
    target=ai.target;
}
target=target||p;const direct=los(p,target,g.doors);ai.pathWait=(ai.pathWait||0)-dt;if(!direct&&(ai.pathWait<=0||!ai.path||!ai.path.length)){ai.path=route(p,target);ai.pathWait=.65+Math.random()*.25}
while(ai.path?.length&&dist(p,ai.path[0])<19)ai.path.shift();const waypoint=direct?target:(ai.path?.[0]||target);const d=dist(p,waypoint);let angle=Math.atan2(waypoint.y-p.y,waypoint.x-p.x);if(attackNow||dash)angle=Math.atan2(target.y-p.y,target.x-p.x);
const obstruction=blockingDoor(p,waypoint,g.doors,null,14);
if(obstruction&&doorTarget(p,g.doors,obstruction.id)){
    return {x:0,y:0,angle:Math.atan2(obstruction.y-p.y,obstruction.x-p.x),sprint:false,attack:false,dash:false,interact:false,holdCollect:true,botDoor:obstruction.id};
}
return {x:d>15?(waypoint.x-p.x)/d:0,y:d>15?(waypoint.y-p.y)/d:0,angle,sprint:run,attack:attackNow,dash,interact:!p.killer&&g.crucifix.available&&dist(p,g.crucifix)<60,holdCollect:false}}
function tick(g,dt){
    dt=clamp(dt,0,.1);
    // Selection is a server-clock phase, not part of the 12-minute match.
    if(g.phase==='selecting'){
        g.selectionRemaining=Math.max(0,g.selectionRemaining-dt);
        if(g.selectionRemaining<=1e-8){
            g.selectionRemaining=0;g.phase='playing';
            for(const p of g.players)p.input={};
            note(g,'The gates are sealed. Trust no one.');
        }
        return;
    }
    if(g.phase!=='playing')return;
    g.remaining=Math.max(0,g.remaining-dt);
    if(g.remaining<=0){end(g,'survivors','Dawn has arrived. The survivors win.');return}
    // Decay all protection before attacks so a newly injured player receives
    // the full three seconds, regardless of iteration order.
    for(const p of g.players){
        p.protectedFor=Math.max(0,p.protectedFor-dt);
        if(p.protectedFor<1e-8)p.protectedFor=0;
    }
    for(const p of g.players){
        if(!p.alive||g.phase!=='playing')continue;
        const i=p.bot?botInput(g,p,dt):p.input;
        p.attackCd=Math.max(0,p.attackCd-dt);p.attackFx=Math.max(0,p.attackFx-dt);
        const motion=advanceMotion(p,i,dt,p.killer,g.revealed);
        move(p,motion.dx,motion.dy,g.doors);
        // Prefer the existing item interactions over doors when they overlap.
        const itemInReach=nearRelic(g,p)||(!p.killer&&nearFragment(g,p));
        collectFragment(g,p,i,dt);
        if(i.interact)interact(g,p);
        if(itemInReach){resetDoorHold(p);if(!i.holdCollect)p.doorLatch=false}
        else useDoor(g,p,i,dt);
        if(i.attack)attack(g,p);
        if(!p.bot){i.attack=false;i.dash=false;i.interact=false}
    }
    if(g.phase==='playing')advanceCrucifix(g,dt);
}
function reset(g){const humans=g.players.filter(p=>!p.bot);Object.assign(g,create(g.code));for(const p of humans)addPlayer(g,p.id,p.name);return g}
function snapshot(g,id){const me=g.players.find(p=>p.id===id),remaining=g.keys.filter(k=>!k.taken);
    // Only the roster and one's own role leave the server during selection.
    // The animation is cosmetic; no player receives the selected person's ID,
    // spawn positions, keys, or role-specific equipment in this phase.
    if(g.phase==='selecting'){
        const locked=g.selectionRemaining<=ROLE_REVEAL_DURATION+1e-8;
        return {code:g.code,phase:g.phase,selection:{duration:g.selectionDuration,remaining:g.selectionRemaining},
            role:locked&&me?(me.killer?'killer':'survivor'):null,me:id,host:g.host,
            remaining:DURATION,revealed:false,found:0,keys:[],keyHint:null,huntHint:null,
            doors:newDoors(),doorAction:null,collection:null,
            crucifix:{...altar,available:false,holder:null,flight:null},events:[],dead:[],winner:null,reason:'',
            players:g.players.map(p=>({id:p.id,name:p.name,bot:p.bot,alive:true,killer:false,
                x:0,y:0,angle:0,crucifix:false,moving:false,attackFx:0,dashTime:0}))};
    }
const nearby=g.phase==='playing'&&me?.alive?remaining.filter(k=>dist(me,k)<=475&&los(me,k,g.doors)):[];
return {code:g.code,phase:g.phase,remaining:g.remaining,revealed:g.revealed,found:g.found,keys:nearby,keyHint:keySignal(g,me,remaining),huntHint:hunterSignal(g,me),doors:g.doors.slice(),doorAction:doorAction(g,me),collection:g.phase==='playing'&&me?.alive&&!me.killer&&me.collectTime>0&&remaining.some(k=>k.id===me.collectId)?{id:me.collectId,elapsed:me.collectTime,required:COLLECT_TIME}:null,crucifix:{...g.crucifix},events:g.events,dead:g.dead,winner:g.winner,reason:g.reason,host:g.host,me:id,role:g.phase==='lobby'?null:me?.killer?'killer':'survivor',players:g.players.map(p=>({id:p.id,name:p.name,bot:p.bot,x:p.x,y:p.y,alive:p.alive,angle:p.angle,crucifix:p.crucifix,moving:p.moving,attackFx:(!p.killer||g.revealed||p.id===id)?p.attackFx:0,dashTime:p.dashTime,killer:g.revealed||g.phase==='ended'||p.id===id?p.killer:false,...(p.id===id||me?.killer||g.revealed?{health:p.alive?p.health:0,protectedFor:p.alive?p.protectedFor:0}:{}),...(p.id===id?{stamina:p.stamina,exhausted:p.exhausted,attackCd:p.attackCd,dashCd:p.dashCd,dashAngle:p.dashAngle,dashRecover:p.dashRecover}:{})}))}}
return {T,C,R,W,H,DURATION,PARTS,MAX,DOOR_HOLD,DOOR_REACH,SELECTION_DURATION,ROLE_REVEAL_DURATION,doorDefs,doorPoint,doorTarget,blockingDoor,COLLECT_TIME,HINT_INTERVAL,HINT_DURATION,WALK_SPEED,SURVIVOR_SPRINT,KILLER_SPRINT,SURVIVOR_DRAIN,KILLER_DRAIN,STAMINA_REGEN,EXHAUSTION_RESET,DASH_COOLDOWN,DASH_DURATION,DASH_SPEED,DASH_RECOVERY,HUNT_DURATION,THROW_SPEED,THROW_RANGE,THROW_HIT_RADIUS,SURVIVOR_HEALTH,HIT_PROTECTION,SCYTHE_RANGE,SCYTHE_COOLDOWN,INJURY_BOOST_DURATION,INJURY_BOOST_MULTIPLIER,INJURY_STAMINA,advanceMotion,grid,rooms,altar,dist,los,free,create,addPlayer,fillBots,start,tick,setInput,snapshot,reset,end};
});
