'use strict';
const $=id=>document.getElementById(id), G=Game, canvas=$('world'), ctx=canvas.getContext('2d'), map=$('map'), mc=map.getContext('2d');
const keys=new Set();let mode=null,local=null,state=null,playerId='you',server='',token='',room='',seq=0,pollTimer=null,pollBusy=false,epoch=0,attack=false,dash=false,interact=false,mouse={x:0,y:0,active:false},cam={x:0,y:0,z:1,w:0,h:0},spectate=0,eventVersion='',lastFrame=performance.now();
// v0.1.1: responsive local movement + interpolated remote snapshots.
const MATCH_POLL=75, LOBBY_POLL=350;
let prediction=null, tracks=new Map(), ping=90, lastSnapshot=0, pendingDash=false;
let connectionKey='', hudKeys=-1, lastHud=0, actionVersion=0, lastLobby='';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const angleMix=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
function resetMotion(){prediction=null;tracks.clear();lastSnapshot=0;pendingDash=false;hudKeys=-1;lastLobby=''}
function worldLOS(a,b,ignore=null){return G.los(a,b,state?.doors,ignore)}
function walkPosition(p,dx,dy){const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/9));for(let n=0;n<steps;n++){if(G.free(p.x+dx/steps,p.y,14,state?.doors))p.x+=dx/steps;if(G.free(p.x,p.y+dy/steps,14,state?.doors))p.y+=dy/steps}}
function sampleTrack(t,now){const f=clamp((now-t.at)/t.span,0,1);return {x:mix(t.from.x,t.to.x,f),y:mix(t.from.y,t.to.y,f),angle:angleMix(t.from.angle,t.to.angle,f)}}
function startPrediction(p,now){prediction={id:p.id,x:p.x,y:p.y,angle:p.angle,stamina:p.stamina??100,health:p.health??G.SURVIVOR_HEALTH,protectedFor:p.protectedFor||0,dashCd:p.dashCd||0,dashTime:p.dashTime||0,dashRecover:p.dashRecover||0,dashAngle:p.dashAngle??p.angle,exhausted:!!p.exhausted,moving:false,fixX:0,fixY:0,lastMove:now,history:[]}}
function acceptSnapshot(next,rtt=0){
 const now=performance.now(), prev=state;
 if(rtt>0)ping=ping*.82+clamp(rtt,1,1000)*.18;
 if(next.phase!=='playing'||prev?.phase!=='playing')resetMotion();
 const interval=lastSnapshot?clamp(now-lastSnapshot,55,180):MATCH_POLL;
 state=next;
 if(next.phase!=='playing'){lastSnapshot=now;return}
 for(const p of next.players){if(p.id===playerId)continue;const old=tracks.get(p.id),from=old?sampleTrack(old,now):p;
  const jump=!p.alive||G.dist(from,p)>180;
  tracks.set(p.id,{from:jump?p:from,to:p,at:now,span:interval});
 }
 const p=me();
 if(!p?.alive){prediction=null;lastSnapshot=now;return}
 if(!prediction||prediction.id!==p.id||!lastSnapshot||now-lastSnapshot>800||
    (next.doors&&!G.free(prediction.x,prediction.y,14,next.doors))){startPrediction(p,now)}
 else{
  // Compare the authoritative snapshot with our predicted position at the
  // estimated simulation time, not with the position drawn ahead of the server.
  const q=prediction, target=now-clamp(ping+MATCH_POLL*.5,35,300);
  let sample=q.history[0]||q;
  for(const h of q.history){sample=h;if(h.at>=target)break}
  if(now-q.lastMove>Math.max(300,ping*2))sample=q;
  const dx=p.x-sample.x,dy=p.y-sample.y;
  if(Math.hypot(dx,dy)>115){startPrediction(p,now)}
  else{q.fixX=dx;q.fixY=dy;if(q.health!==p.health||Math.abs(q.stamina-p.stamina)>15||q.exhausted!==!!p.exhausted){q.stamina=p.stamina;q.exhausted=!!p.exhausted;}
    q.health=p.health??G.SURVIVOR_HEALTH;q.protectedFor=p.protectedFor||0;
    if(p.dashCd>0){
      const cd=Math.max(0,p.dashCd-ping/1000);
      if(q.dashCd<=0&&cd>0){q.dashTime=Math.max(0,(p.dashTime||0)-ping/1000);q.dashAngle=p.dashAngle??p.angle}
      q.dashCd=Math.max(q.dashCd,cd);
      q.dashRecover=Math.max(q.dashRecover||0,(p.dashRecover||0)-ping/1000);
    }}
 }
 lastSnapshot=now;
}
function visualPlayer(p,now=performance.now()){
 if(mode!=='online'||state?.phase!=='playing'||!p.alive)return p;
 if(p.id===playerId&&prediction)return {...p,x:prediction.x,y:prediction.y,angle:prediction.angle,moving:prediction.moving,stamina:prediction.stamina,dashTime:prediction.dashTime,dashCd:prediction.dashCd,dashRecover:prediction.dashRecover,exhausted:prediction.exhausted};
 const track=tracks.get(p.id);return track?{...p,...sampleTrack(track,now)}:p
}
function predictFrame(dt,now){
 const p=me(),q=prediction;if(!q||!p?.alive||state?.phase!=='playing'||now-lastSnapshot>800)return;
 const i={...movementInput(),dash:pendingDash};
 pendingDash=false;
 q.protectedFor=Math.max(0,(q.protectedFor||0)-dt);
 const motion=G.advanceMotion(q,i,dt,state.role==='killer',state.revealed);
 if(q.moving)q.lastMove=now;
 walkPosition(q,motion.dx,motion.dy);
 // Correction is spread across frames and remains collision-aware.
 const f=1-Math.exp(-dt*12),cx=q.fixX*f,cy=q.fixY*f;walkPosition(q,cx,cy);q.fixX-=cx;q.fixY-=cy;
 q.history.push({at:now,x:q.x,y:q.y});while(q.history.length>90||q.history[0]?.at<now-1500)q.history.shift()
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function show(id,on=true){$(id).hidden=!on}
function connection(label,online){const k=label+'|'+online;if(k===connectionKey)return;connectionKey=k;$('connection').innerHTML='<i></i>'+esc(label);$('connection').classList.toggle('connected',online)}
function setup(type){mode=type;show('setup');show('localFields',type==='local');show('onlineFields',type==='online');$('setupTag').textContent=type==='local'?'PRACTICE':'MULTIPLAYER';$('setupTitle').textContent=type==='local'?'Enter the sanctuary':'Find your party';$('setupDesc').textContent=type==='local'?'Choose your role and practice against bots.':'Create a private room or join a friend.';$('error').textContent='';try{$('name').value=localStorage.getItem('crucifix-name')||$('name').value;$('server').value=localStorage.getItem('crucifix-server')||defaultServer()}catch{}}
function name(){const n=$('name').value.trim().slice(0,18)||'Player';try{localStorage.setItem('crucifix-name',n)}catch{}return n}
function cleanInput(){keys.clear();attack=dash=interact=pendingDash=false;mouse.active=false}
function gameView(){show('menu',false);show('setup',false);show('lobby',false);show('selection',false);show('game');show('leave');show('result',false);cleanInput();eventVersion='';canvas.focus()}
function localStart(){
    resetMotion();mode='local';local=G.create();playerId='you';G.addPlayer(local,playerId,name());G.fillBots(local,+$('count').value);
    const r=$('role').value,bots=local.players.filter(p=>p.bot);
    // Random practice includes every participant; retain explicit training roles.
    const forced=r==='killer'?'you':r==='survivor'?bots[Math.floor(Math.random()*bots.length)]?.id:null;
    G.start(local,forced,G.SELECTION_DURATION);state=G.snapshot(local,playerId);seq=0;
    connection('Local practice',false);
    if(state.phase==='selecting')selectionView();else{gameView();updateHud()}
}
function setSelectionText(id,value){const el=$(id);if(el.textContent!==value)el.textContent=value}
function selectionView(){
    if($('selection').hidden){
        for(const id of ['menu','setup','lobby','result','game','leave'])show(id,false);
        show('selection');cleanInput();setSelectionText('selectionRole','');$('selectionLeave').focus();
    }
    updateSelection();
}
function updateSelection(){
    if(state?.phase!=='selecting'||!state.selection)return;
    const {duration,remaining}=state.selection;
    const elapsed=clamp(duration-remaining+(mode==='online'?Math.min(.4,Math.max(0,(performance.now()-lastSnapshot)/1000)):0),0,duration);
    const locked=state.role==='killer'||state.role==='survivor';
    const panel=$('selectionPanel');
    panel.classList.toggle('is-killer',locked&&state.role==='killer');
    panel.classList.toggle('is-locked',locked);
    show('selectionRoll',!locked);show('selectionOutcome',locked);
    setSelectionText('selectionTitle',locked?'Your role is sealed':'Choosing the killer');
    setSelectionText('selectionCount',state.players.length+' participants · '+state.players.filter(p=>p.bot).length+' bots');
    if(!locked){
        // The spinning roster is cosmetic and never ends on the real killer's name.
        const names=state.players;
        if(names.length){
            const index=Math.floor(elapsed*8)%names.length;
            const label=p=>p.name+(p.bot?' · BOT':p.id===playerId?' · YOU':'');
            for(const [id,delta] of [['selectionPrev',-1],['selectionName',0],['selectionNext',1]])
                setSelectionText(id,label(names[(index+delta+names.length)%names.length]));
        }
        setSelectionText('selectionCaption','The killer’s identity will remain hidden.');
    }else{
        setSelectionText('selectionRole',state.role==='killer'?'YOU ARE THE KILLER':'YOU ARE A SURVIVOR');
        setSelectionText('selectionCaption',state.role==='killer'?'Blend in. Do not reveal your identity.':'Trust no one. Find the fragments or survive until dawn.');
    }
    setSelectionText('selectionTime',Math.max(1,Math.ceil(duration-elapsed))+'s');
    $('selectionBar').style.width=(100*clamp(elapsed/duration,0,1)).toFixed(1)+'%';
}
function routeRoundView(before,throttled=false){
    if(state.phase==='selecting'){selectionView();return}
    if(state.phase==='lobby'){
        show('selection',false);
        if(before!=='lobby'){show('result',false);show('game',false);show('lobby');show('leave')}
        renderLobby();return;
    }
    if(before==='lobby'||before==='selecting'||$('game').hidden)gameView();
    const now=performance.now();
    if(!throttled||before!==state.phase||now-lastHud>=100){lastHud=now;updateHud()}
}
function defaultServer(){return location.hostname?.endsWith('github.io')?'https://crucifix-server.onrender.com':/^https?:/.test(location.protocol)?location.origin:''}
async function request(path,data,base=server){const response=await fetch(base+path,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(data),signal:AbortSignal.timeout(path==='/api/create'||path==='/api/join'?65000:6000)});let j;try{j=await response.json()}catch{throw Error('Not a Crucifix multiplayer server.')}if(!response.ok||j.error)throw Error(j.error||'Server error');return j}
async function enterOnline(create){$('error').textContent='Connecting…';$('create').disabled=$('join').disabled=true;try{server=($('server').value.trim()||defaultServer()).replace(/\/+$/,'');if(!/^https?:\/\//i.test(server))throw Error('Enter the HTTP or HTTPS address of your game server.');const j=await request(create?'/api/create':'/api/join',{name:name(),code:$('roomCode').value.trim().toUpperCase()});room=j.code;token=j.token;playerId=j.id;resetMotion();state=j.state;mode='online';seq=0;try{localStorage.setItem('crucifix-server',$('server').value.trim())}catch{}show('setup',false);show('menu',false);show('lobby');show('leave');connection('Room '+room,true);renderLobby();const e=++epoch;clearTimeout(pollTimer);poll(e)}catch(e){$('error').textContent=e.message==='Failed to fetch'?'Could not reach the multiplayer server. Check the URL and HTTPS settings.':e.message}finally{$('create').disabled=$('join').disabled=false}}
function renderLobby(){if(!state)return;const version=state.host+'|'+state.players.map(p=>p.id+':'+p.name+':'+p.bot).join(',');if(version===lastLobby)return;lastLobby=version;$('lobbyCode').textContent=state.code;$('lobbyList').innerHTML=state.players.map(p=>'<div class="lobby-player"><b>'+esc(p.name)+(p.id===playerId?' (you)':'')+'</b><span>'+(p.id===state.host?'HOST':p.bot?'BOT':'READY')+'</span></div>').join('');const host=state.host===playerId;show('fillLabel',host);show('startOnline',host);$('lobbyStatus').textContent=host?'Start with bots or invite up to 10 players.':'Waiting for the host to start…'}
async function poll(e){
 if(e!==epoch||mode!=='online')return;
 if(pollBusy){pollTimer=setTimeout(()=>poll(e),50);return}
 pollBusy=true;const began=performance.now(),version=actionVersion;
 try{
  const j=await request('/api/sync',{code:room,token,seq:++seq,input:readInput()});
  if(e!==epoch||version!==actionVersion)return;
  const previous=state?.phase;acceptSnapshot(j.state,performance.now()-began);connection('Room '+room,true);
  routeRoundView(previous);
 }catch(err){
  if(e===epoch){connection('Reconnecting…',false);$('lobbyStatus').textContent=err.message;
   if(err.message==='Room not found'||err.message==='Session expired'){await exit();alert('The multiplayer room has closed.')}}
 }finally{
  pollBusy=false;if(e===epoch&&mode==='online'){const period=state?.phase==='playing'?MATCH_POLL:state?.phase==='selecting'?120:LOBBY_POLL;pollTimer=setTimeout(()=>poll(e),Math.max(15,period-(performance.now()-began)))}
 }
}
async function onlineAction(path,extra={}){
 const currentEpoch=epoch;actionVersion++;try{
  const began=performance.now(),j=await request(path,{code:room,token,...extra});if(currentEpoch!==epoch)return;
  actionVersion++;const before=state?.phase;acceptSnapshot(j.state,performance.now()-began);
  routeRoundView(before);
 }catch(e){if(currentEpoch===epoch){$('lobbyStatus').textContent=e.message;if(!$('result').hidden)alert(e.message)}}
}
async function exit(){const was=mode;if(was==='online'&&token)request('/api/leave',{code:room,token}).catch(()=>{});epoch++;clearTimeout(pollTimer);resetMotion();mode=null;state=null;local=null;token='';room='';cleanInput();for(const id of ['game','lobby','selection','result','setup','leave'])show(id,false);show('menu');connection('Offline',false)}
$('selectionLeave').onclick=()=>exit();$('play').onclick=()=>setup('local');$('online').onclick=()=>setup('online');$('closeSetup').onclick=()=>{show('setup',false);mode=null};$('localStart').onclick=localStart;$('create').onclick=()=>enterOnline(true);$('join').onclick=()=>enterOnline(false);$('startOnline').onclick=()=>onlineAction('/api/start',{fill:$('fillBots').checked});$('exitLobby').onclick=exit;$('leave').onclick=exit;$('mainMenu').onclick=exit;$('again').onclick=()=>mode==='local'?localStart():state?.host===playerId?onlineAction('/api/reset'):exit();
const held=k=>keys.has(k);function me(){return state?.players.find(p=>p.id===playerId)}
function viewer(){const p=me();if(p?.alive)return visualPlayer(p);const alive=state?.players.filter(a=>a.alive)||[];const selected=alive[spectate%Math.max(1,alive.length)]||p;return selected?visualPlayer(selected):null}
function movementInput(){const x=(held('d')||held('arrowright')?1:0)-(held('a')||held('arrowleft')?1:0),y=(held('s')||held('arrowdown')?1:0)-(held('w')||held('arrowup')?1:0),raw=me(),p=raw?visualPlayer(raw):null;let angle=p?.angle||0;if(mouse.active&&p){angle=Math.atan2(mouse.y/cam.z+cam.y-p.y,mouse.x/cam.z+cam.x-p.x)}else if(x||y)angle=Math.atan2(y,x);return {x,y,angle,sprint:held('shift')}}
function readInput(){const i={...movementInput(),attack:attack||held(' '),dash,interact:interact||held('e'),holdCollect:held('e')};attack=dash=interact=false;return i}
window.addEventListener('keydown',e=>{if($('game').hidden||e.target.matches('input,select,textarea'))return;let k=e.key.toLowerCase();if([' ','arrowup','arrowdown','arrowleft','arrowright','tab'].includes(k))e.preventDefault();if(!e.repeat){if(k==='e')interact=true;if(k==='tab'&&!me()?.alive)spectate++}keys.add(k)});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',cleanInput);canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();mouse={x:e.clientX-r.left,y:e.clientY-r.top,active:true}});canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==2)return;
    if(state?.phase!=='playing'||!me()?.alive)return;
    const r=canvas.getBoundingClientRect();
    mouse={x:e.clientX-r.left,y:e.clientY-r.top,active:true};
    if(e.button===0)attack=true;
    else if(state.role==='killer'&&state.revealed){dash=true;pendingDash=true;e.preventDefault()}
    canvas.focus();
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
function updateHealthStatus(p,role){
 const el=$('playerStatus');
 const health=p?.health??G.SURVIVOR_HEALTH,protection=p?.protectedFor||0;
 el.textContent=!p?.alive?'SPECTATING · TAB':role==='killer'?'ALIVE':
    'HP '+health+'/'+G.SURVIVOR_HEALTH+(protection>0&&state.phase==='playing'?' · SAFE '+(Math.ceil(protection*10-1e-8)/10).toFixed(1)+'s':'');
 el.style.color=p?.alive&&role==='survivor'?(protection>0&&state.phase==='playing'?'#9ce4db':health<G.SURVIVOR_HEALTH?'#f37877':'#bdd2bc'):'#bdd2bc';
}
function updateHud(){if(!state||state.phase==='lobby'||state.phase==='selecting')return;const raw=me(),p=raw?visualPlayer(raw):null,r=state.role,remain=Math.ceil(state.remaining);$('timer').textContent=[Math.floor(remain/60),remain%60].map(n=>String(n).padStart(2,'0')).join(':');$('roleTag').textContent=r==='killer'?'KILLER':'SURVIVOR';$('roleTag').classList.toggle('killer',r==='killer');$('revealed').textContent=state.revealed?'KILLER REVEALED':'KILLER HIDDEN';$('revealed').classList.toggle('danger',state.revealed);$('alive').textContent=(state.players.filter(q=>q.alive).length-(state.players.some(q=>q.alive&&q.killer)?1:state.revealed||state.phase==='ended'?0:1))+' survivors left';
if(hudKeys!==state.found){hudKeys=state.found;$('keyIcons').innerHTML=Array.from({length:G.PARTS},(_,i)=>'<b class="'+(i<state.found?'found':'')+'">◆</b>').join('')+'<span>'+state.found+'/'+G.PARTS+'</span>';}
$('objectiveText').textContent=state.crucifix.flight?'Crucifix in flight':state.crucifix.holder?'Crucifix claimed':state.crucifix.available?'Crucifix ready to recover':state.found===G.PARTS?'Crucifix expended':'Find the key fragments';updateHealthStatus(p,r);$('stamina').style.width=(p?.stamina||0)+'%';show('dashMeter',r==='killer');$('dashText').textContent=!state.revealed?'DASH LOCKED':p?.dashTime>0?'DASHING':p?.dashRecover>0?'RECOVERING':p?.dashCd>0?'DASH '+p.dashCd.toFixed(1)+'s':'DASH READY · RMB';$('dashBar').style.width=state.revealed?100*clamp(1-(p?.dashCd||0)/G.DASH_COOLDOWN,0,1)+'%':'0%';$('mission').textContent=r==='killer'?state.revealed?'Right-click to dash. Swing after recovery.':'Blend in. Your first elimination reveals you.':p?.crucifix?'Aim and left-click / SPACE to throw the crucifix.':'Find the fragments. Stay alive.';
const ev=state.events.map(e=>e.id).join(',');if(ev!==eventVersion){eventVersion=ev;$('feed').innerHTML=state.events.slice(0,4).map(e=>'<div class="event '+esc(e.type)+'">'+esc(e.text)+'</div>').join('')}
let prompt='';if(p?.alive&&r==='survivor'){if(state.keys.some(k=>G.dist(p,k)<55&&worldLOS(p,k)))prompt='HOLD E · Collect fragment (5s)';if(state.crucifix.available&&G.dist(p,state.crucifix)<65&&worldLOS(p,state.crucifix))prompt='E · Take the crucifix';if(p.crucifix)prompt=state.revealed?'AIM + CLICK / SPACE · Throw crucifix':'Crucifix ready · wait for killer reveal'}$('prompt').textContent=prompt;updateKeyHud(p);updateDoorHud(p);
if(state.phase==='ended'){show('result');$('resultTitle').textContent=state.winner==='killer'?'The killer wins':'The survivors win';$('resultReason').textContent=state.reason;$('again').textContent=mode==='online'&&state.host!==playerId?'Return to menu':'Play again'}
}
// Original in-engine graphics: hand-drawn game silhouettes and a tiled abbey.
function relic(c,x,y,scale=1,color='#f5cb86'){c.save();c.translate(x,y);c.scale(scale,scale);c.shadowColor=color;c.shadowBlur=15;c.fillStyle=color;c.fillRect(-3,-16,6,36);c.fillRect(-12,-7,24,6);c.shadowBlur=0;c.restore()}
function drawArt(){const c=$('art').getContext('2d'),w=640,h=520;c.clearRect(0,0,w,h);c.fillStyle='#1b181c';c.beginPath();c.arc(320,255,207,0,Math.PI*2);c.fill();c.strokeStyle='#553e3e';c.lineWidth=1;c.stroke();c.beginPath();c.arc(320,255,190,0,Math.PI*2);c.stroke();for(let i=0;i<36;i++){const a=i*Math.PI/18;const r=i%3===0?201:197;c.beginPath();c.moveTo(320+Math.cos(a)*r,255+Math.sin(a)*r);c.lineTo(320+Math.cos(a)*185,255+Math.sin(a)*185);c.stroke()}
const grad=c.createRadialGradient(320,205,20,320,250,195);grad.addColorStop(0,'#846048');grad.addColorStop(1,'#211b20');c.fillStyle=grad;c.beginPath();c.moveTo(198,421);c.lineTo(198,180);c.quadraticCurveTo(198,100,320,55);c.quadraticCurveTo(442,100,442,180);c.lineTo(442,421);c.closePath();c.fill();c.strokeStyle='#806252';c.lineWidth=3;c.stroke();c.strokeStyle='#503e3c';c.lineWidth=1;for(let i=0;i<6;i++){c.beginPath();c.moveTo(200,190+i*37);c.lineTo(440,190+i*37);c.stroke()}c.fillStyle='#141216';c.fillRect(210,390,220,32);c.fillStyle='#69524a';c.fillRect(254,365,132,22);c.fillRect(275,323,90,42);relic(c,320,230,4.4,'#e7b87b');for(const x of [234,406]){c.fillStyle='#d5b79a';c.fillRect(x-3,325,6,47);c.fillStyle='#e7a25e';c.beginPath();c.ellipse(x,320,4,10,0,0,Math.PI*2);c.fill()}c.fillStyle='#c38677';c.font='12px Georgia';c.textAlign='center';c.fillText('XII',320,100)}
drawArt();
function floor(c,x,y){const t=G.T,seed=(x*83+y*47)%9;c.fillStyle=['#262329','#27242a','#29262b'][seed%3];c.fillRect(x*t,y*t,t,t);c.strokeStyle='#302c31';c.lineWidth=1;c.strokeRect(x*t+.5,y*t+.5,t-1,t-1);if(seed===0){c.strokeStyle='#363035';c.beginPath();c.moveTo(x*t+8,y*t+12);c.lineTo(x*t+24,y*t+19);c.lineTo(x*t+20,y*t+29);c.stroke()}}
function wall(c,x,y){const t=G.T,X=x*t,Y=y*t;c.fillStyle='#141217';c.fillRect(X,Y,t,t);c.fillStyle='#38313a';c.fillRect(X+2,Y+2,t-4,t-12);c.strokeStyle='#4b3b44';c.strokeRect(X+3,Y+3,t-6,t-14);c.fillStyle='#252129';c.fillRect(X+2,Y+t-10,t-4,9);c.strokeStyle='#2c252e';c.beginPath();c.moveTo(X+3,Y+t/2-5);c.lineTo(X+t-3,Y+t/2-5);c.stroke()}
let cachedMap=null;
const MAP_CHUNK_TILES=8,MAP_CHUNK_LIMIT=28;
const mapChunks=new Map();
function prepareMap(){
    if(cachedMap)return;
    cachedMap=document.createElement('canvas');
    cachedMap.width=map.width;cachedMap.height=map.height;
    const m=cachedMap.getContext('2d'),s=map.width/G.C;
    m.fillStyle='#141215';m.fillRect(0,0,map.width,map.height);
    for(let y=0;y<G.R;y++)for(let x=0;x<G.C;x++){
        m.fillStyle=G.grid[y][x]?'#574952':'#29252b';
        m.fillRect(x*s,y*s,s+.2,s+.2);
    }
    const a=G.altar;
    m.fillStyle='#bd9368';m.fillRect(a.x/G.T*s-2,a.y/G.T*s-2,4,4);
}
function getMapChunk(cx,cy){
    const key=cx+':'+cy;
    if(mapChunks.has(key)){
        const image=mapChunks.get(key);
        mapChunks.delete(key);mapChunks.set(key,image);
        return image;
    }
    const x0=cx*MAP_CHUNK_TILES,y0=cy*MAP_CHUNK_TILES;
    const x1=Math.min(G.C,x0+MAP_CHUNK_TILES),y1=Math.min(G.R,y0+MAP_CHUNK_TILES);
    const image=document.createElement('canvas');
    image.width=(x1-x0)*G.T;image.height=(y1-y0)*G.T;
    const c=image.getContext('2d');
    c.translate(-x0*G.T,-y0*G.T);
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)
        G.grid[y][x]?wall(c,x,y):floor(c,x,y);
    c.textAlign='center';c.font='11px Georgia';
    for(const r of G.rooms){
        if(r.x<x0-2||r.x>x1+2||r.y<y0-1||r.y>y1+1)continue;
        c.fillStyle='#89747865';
        c.fillText(r.name,(r.x+.5)*G.T,(r.y+.5)*G.T-28);
    }
    const a=G.altar;
    if(a.x+56>=x0*G.T&&a.x-56<=x1*G.T&&a.y+56>=y0*G.T&&a.y-56<=y1*G.T){
        c.fillStyle='#4b353b';c.fillRect(a.x-42,a.y-23,84,46);
        c.strokeStyle='#8d6555';c.strokeRect(a.x-42,a.y-23,84,46);
        c.strokeStyle='#a9866066';c.beginPath();c.arc(a.x,a.y,53,0,Math.PI*2);c.stroke();
    }
    mapChunks.set(key,image);
    return image;
}
function drawMapBackground(c){
    prepareMap();
    const size=MAP_CHUNK_TILES*G.T;
    const x0=Math.max(0,Math.floor(cam.x/size)),y0=Math.max(0,Math.floor(cam.y/size));
    const x1=Math.min(Math.ceil(G.C/MAP_CHUNK_TILES)-1,Math.floor((cam.x+cam.w/cam.z)/size));
    const y1=Math.min(Math.ceil(G.R/MAP_CHUNK_TILES)-1,Math.floor((cam.y+cam.h/cam.z)/size));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)
        c.drawImage(getMapChunk(x,y),x*size,y*size);
    const limit=Math.max(MAP_CHUNK_LIMIT,(x1-x0+1)*(y1-y0+1)+4);
    while(mapChunks.size>limit)mapChunks.delete(mapChunks.keys().next().value);
}
// Dynamic door panels are drawn over cached map chunks; no map-cache rebuilds.
function drawDoors(c){
    if(!state?.doors||!G.doorDefs)return;
    const reach=state.doorAction?.id;
    for(const d of G.doorDefs){
        if(d.x+d.w/2<cam.x||d.y+d.h/2<cam.y||
           d.x-d.w/2>cam.x+cam.w/cam.z||d.y-d.h/2>cam.y+cam.h/cam.z)continue;
        c.save();c.translate(d.x,d.y);if(d.axis==='h')c.rotate(Math.PI/2);
        // Stone jambs and brass threshold identify open doorways.
        c.fillStyle='#565049';c.fillRect(-10,-65,20,7);c.fillRect(-10,58,20,7);
        c.strokeStyle='#b48e66';c.lineWidth=1.5;
        if(state.doors[d.id]){
            c.fillStyle='#2e1c19';c.fillRect(-6,-64,12,128);
            c.fillStyle='#654739';c.fillRect(-4,-61,8,122);
            c.strokeStyle='#92705a';c.beginPath();
            for(let y=-52;y<60;y+=16){c.moveTo(-4,y);c.lineTo(4,y)}c.stroke();
            c.fillStyle='#d5b078';c.fillRect(-3,-8,6,16);
            c.strokeStyle='#9a7858';c.strokeRect(-6,-63,12,126);
        }else{
            c.fillStyle='#70503b';c.fillRect(-6,-64,12,10);c.fillRect(-6,54,12,10);
            c.strokeStyle='#8c6a4b70';c.beginPath();c.moveTo(0,-54);c.lineTo(0,54);c.stroke();
        }
        if(reach===d.id&&state.phase==='playing'&&me()?.alive){
            c.strokeStyle=state.doorAction.blocked?'#c16b57':'#e6bb7c';
            c.lineWidth=2;c.strokeRect(-10,-65,20,130);
        }
        c.restore();
    }
}
function drawPlayer(c,p,view,time){if(!p.alive)return;const killer=state.revealed&&p.killer;const isMe=p.id===playerId;const walk=p.moving?Math.sin(time*12+p.id.length)*4:0;c.save();c.translate(p.x,p.y);
if(state.phase==='playing'&&p.protectedFor>0){
    c.save();c.strokeStyle='#9ce4db';c.globalAlpha=.72+.23*Math.sin(time*8);
    c.lineWidth=2;c.beginPath();c.arc(0,0,27,0,Math.PI*2);c.stroke();c.restore();
}
if(p.dashTime>0){c.strokeStyle='#e49a8766';c.lineWidth=6;c.beginPath();c.moveTo(0,0);c.lineTo(-Math.cos(p.angle)*40,-Math.sin(p.angle)*40);c.stroke()}c.fillStyle='#0a080c85';c.beginPath();c.ellipse(2,10,20,13,0,0,Math.PI*2);c.fill();if(isMe){c.strokeStyle='#d9b17c';c.lineWidth=1.5;c.beginPath();c.arc(0,0,22,0,Math.PI*2);c.stroke()}c.rotate(p.angle+Math.PI/2);c.fillStyle='#35323b';c.fillRect(-10,6+walk,8,11);c.fillRect(2,6-walk,8,11);c.fillStyle='#8c8586';c.beginPath();c.ellipse(0,-1,13,17,0,0,Math.PI*2);c.fill();c.strokeStyle='#a7a0a0';c.lineWidth=1.2;c.stroke();c.fillStyle='#4e4b54';c.beginPath();c.ellipse(0,-6,9,10,0,0,Math.PI*2);c.fill();c.fillStyle='#d2c8bc';c.fillRect(-5,-12,10,4);
if(killer){c.strokeStyle='#ba8c70';c.lineWidth=3;c.beginPath();c.moveTo(14,17);c.lineTo(17,-29);c.stroke();c.fillStyle='#ded9df';c.beginPath();c.moveTo(17,-27);c.quadraticCurveTo(0,-40,-14,-24);c.quadraticCurveTo(2,-32,17,-16);c.closePath();c.fill()}
if(p.crucifix)relic(c,-16,-7,.6);c.restore();
if(p.attackFx>0&&(killer||p.crucifix)){c.save();c.translate(p.x,p.y);c.strokeStyle=p.crucifix?'#ffe5ab':'#cc9d9a';c.globalAlpha=Math.min(1,p.attackFx*4);c.lineWidth=5;c.beginPath();if(p.crucifix)c.arc(0,0,100*(1-p.attackFx/.5),0,Math.PI*2);else c.arc(0,0,G.SCYTHE_RANGE,p.angle-1.1,p.angle+1.1);c.stroke();c.restore()}c.font='11px Segoe UI';c.textAlign='center';c.fillStyle=killer?'#ffa198':isMe?'#f5d2a2':'#c6c1cb';c.fillText(isMe?'YOU':p.name,p.x,p.y+32);
if(p.health===1&&!killer&&!isMe){
    c.fillStyle='#f37877';c.beginPath();c.arc(p.x,p.y-25,3,0,Math.PI*2);c.fill();
}}
// The mist uses a pre-rendered texture. No per-frame particle or gradient allocation.
const KILLER_MIST_RADIUS=112;
let killerMistTexture=null;
function getKillerMistTexture(){
    if(killerMistTexture)return killerMistTexture;
    const sprite=document.createElement('canvas'),size=256;
    sprite.width=sprite.height=size;
    const c=sprite.getContext('2d');
    function cloud(x,y,r,alpha){
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,'rgba(255,24,38,'+alpha+')');
        g.addColorStop(.28,'rgba(235,12,35,'+(alpha*.78)+')');
        g.addColorStop(.65,'rgba(174,7,23,'+(alpha*.32)+')');
        g.addColorStop(1,'rgba(140,0,17,0)');
        c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
    }
    cloud(128,128,124,.48);
    cloud(90,110,88,.25);cloud(160,105,82,.22);
    cloud(132,168,84,.26);cloud(169,153,69,.20);
    cloud(115,119,53,.28);
    killerMistTexture=sprite;return sprite;
}
function visibleKillerMist(p,v){
    if(state?.phase!=='playing'||!state.revealed||!p.alive||!p.killer)return false;
    const x=(p.x-cam.x)*cam.z,y=(p.y-cam.y)*cam.z,r=KILLER_MIST_RADIUS*cam.z*1.08;
    if(x<-r||y<-r||x>cam.w+r||y>cam.h+r)return false;
    // The mist is a warning in the visible arena, not a wallhack.
    return p.id===v.id||worldLOS(v,p);
}
function drawKillerMist(p,time){
    const x=(p.x-cam.x)*cam.z,y=(p.y-cam.y)*cam.z;
    const radius=KILLER_MIST_RADIUS*cam.z*(1+.045*Math.sin(time*2.7));
    ctx.save();ctx.translate(x,y);ctx.rotate(time*.15);
    ctx.globalCompositeOperation='screen';
    ctx.globalAlpha=.88+.10*Math.sin(time*2.1);
    ctx.drawImage(getKillerMistTexture(),-radius,-radius,radius*2,radius*2);
    ctx.restore();
}
function render(time){if(!state||$('game').hidden)return;const v=viewer();if(!v)return;const rect=canvas.getBoundingClientRect();let w=rect.width,h=rect.height,dpr=Math.min(devicePixelRatio||1,1.5);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#101014';ctx.fillRect(0,0,w,h);const z=Math.max(.65,Math.min(1.13,w/900));cam={w,h,z,x:Math.max(0,Math.min(G.W-w/z,v.x-w/(2*z))),y:Math.max(0,Math.min(G.H-h/z,v.y-h/(2*z)))};ctx.save();ctx.scale(z,z);ctx.translate(-cam.x,-cam.y);drawMapBackground(ctx);drawDoors(ctx);const a=G.altar;if(!state.crucifix.available&&state.found<G.PARTS){ctx.fillStyle='#8c7068';ctx.fillRect(a.x-6,a.y-4,12,10);ctx.strokeStyle='#b2957b';ctx.beginPath();ctx.arc(a.x,a.y-4,4,Math.PI,0);ctx.stroke()}
for(const k of state.keys){if(G.dist(v,k)>420||!worldLOS(v,k))continue;ctx.save();ctx.translate(k.x,k.y);ctx.rotate(time*.7);ctx.shadowColor='#e1b076';ctx.shadowBlur=14;ctx.fillStyle='#edbd7c';ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(9,0);ctx.lineTo(0,11);ctx.lineTo(-9,0);ctx.closePath();ctx.fill();ctx.restore()}
if(state.crucifix.available&&G.dist(v,state.crucifix)<475&&worldLOS(v,state.crucifix))relic(ctx,state.crucifix.x,state.crucifix.y,1.15);
drawThrownCrucifix(v,time);
for(const d of state.dead){if(G.dist(v,d)>415||!worldLOS(v,d))continue;ctx.strokeStyle='#927a7b';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(d.x-7,d.y-7);ctx.lineTo(d.x+7,d.y+7);ctx.moveTo(d.x+7,d.y-7);ctx.lineTo(d.x-7,d.y+7);ctx.stroke()}
let mistOrigin=null;
for(const raw of state.players){
    const p=visualPlayer(raw,time*1000),mist=visibleKillerMist(p,v);
    if(mist)mistOrigin=p;
    if(p.id===v.id||mist||(G.dist(v,p)<390&&worldLOS(v,p)))drawPlayer(ctx,p,v,time);
}
ctx.restore();const vx=(v.x-cam.x)*z,vy=(v.y-cam.y)*z;let grad=ctx.createRadialGradient(vx,vy,85*z,vx,vy,430*z);grad.addColorStop(0,'#08070a00');grad.addColorStop(.55,'#08070a14');grad.addColorStop(1,'#08070ad8');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);if(mistOrigin)drawKillerMist(mistOrigin,time);drawMinimap(v);drawKeyGuide(v,time);drawHuntGuide(v)}
function visibleKeyHints(){
    if(state?.phase!=='playing'||state.role!=='survivor'||!me()?.alive||!(state.keyHint?.seconds>0))return [];
    return state.keyHint.sites||[];
}
function visibleHuntHints(){
    if(state?.phase!=='playing'||state.role!=='killer'||!me()?.alive||!(state.huntHint?.seconds>0))return [];
    return state.huntHint.sites||[];
}
function drawMinimap(v){
    prepareMap();const s=map.width/G.C;
    mc.drawImage(cachedMap,0,0);
    if(state?.doors&&G.doorDefs)for(const d of G.doorDefs){
        if(!state.doors[d.id])continue;
        mc.strokeStyle='#ba8c63';mc.lineWidth=1.2;mc.beginPath();
        mc.moveTo((d.x-(d.axis==='h'?d.w/2:0))/G.T*s,(d.y-(d.axis==='v'?d.h/2:0))/G.T*s);
        mc.lineTo((d.x+(d.axis==='h'?d.w/2:0))/G.T*s,(d.y+(d.axis==='v'?d.h/2:0))/G.T*s);mc.stroke();
    }
    for(const k of visibleKeyHints()){
        const x=k.x/G.T*s,y=k.y/G.T*s;
        mc.fillStyle='#ffcb63';mc.strokeStyle='#241714';mc.lineWidth=1;
        mc.beginPath();mc.moveTo(x,y-4);mc.lineTo(x+4,y);mc.lineTo(x,y+4);mc.lineTo(x-4,y);mc.closePath();mc.fill();mc.stroke();
    }
    for(const k of visibleHuntHints()){
        mc.fillStyle='#f37877';mc.strokeStyle='#241714';mc.lineWidth=1;
        mc.beginPath();mc.arc(k.x/G.T*s,k.y/G.T*s,3.8,0,Math.PI*2);mc.fill();mc.stroke();
    }
    mc.fillStyle='#fff0d6';mc.beginPath();mc.arc(v.x/G.T*s,v.y/G.T*s,3,0,Math.PI*2);mc.fill();
}
function drawKeyGuide(v,time){
    const hints=visibleKeyHints();
    if(!hints.length)return;
    const target=hints.reduce((a,b)=>G.dist(v,a)<=G.dist(v,b)?a:b);
    const x=(target.x-cam.x)*cam.z,y=(target.y-cam.y)*cam.z;
    const near=G.dist(v,target),dx=target.x-v.x,dy=target.y-v.y;
    ctx.save();ctx.strokeStyle='#ffce78';ctx.fillStyle='#ffce78';
    ctx.lineWidth=2;ctx.shadowColor='#db933e';ctx.shadowBlur=9;
    if(x>30&&x<cam.w-30&&y>35&&y<cam.h-35){
        ctx.beginPath();ctx.arc(x,y,15+3*Math.sin(time*5),0,Math.PI*2);ctx.stroke();
        ctx.font='bold 11px Segoe UI';ctx.textAlign='center';ctx.fillText('KEY',x,y-24);
    }else{
        const vx=(v.x-cam.x)*cam.z,vy=(v.y-cam.y)*cam.z,angle=Math.atan2(dy,dx);
        const ax=clamp(vx+Math.cos(angle)*82,25,Math.max(25,cam.w-25));
        const ay=clamp(vy+Math.sin(angle)*82,35,Math.max(35,cam.h-35));
        ctx.translate(ax,ay);ctx.rotate(angle);
        ctx.beginPath();ctx.moveTo(15,0);ctx.lineTo(-8,-9);ctx.lineTo(-4,0);ctx.lineTo(-8,9);ctx.closePath();ctx.fill();
        ctx.rotate(-angle);ctx.font='bold 10px Segoe UI';ctx.textAlign='center';
        ctx.fillText('KEY · '+Math.ceil(near/G.T)+' tiles',0,23);
    }
    ctx.restore();
}
function drawThrownCrucifix(v,time){
    const c=state.crucifix,f=c.flight;
    if(!f||G.dist(v,c)>500||!worldLOS(v,c))return;
    ctx.save();ctx.strokeStyle='#efc78088';ctx.lineWidth=4;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(c.x-Math.cos(f.angle)*25,c.y-Math.sin(f.angle)*25);
    ctx.lineTo(c.x,c.y);ctx.stroke();
    ctx.translate(c.x,c.y);ctx.rotate(f.angle+time*11);
    relic(ctx,0,0,.92,'#ffde9a');ctx.restore();
}
function drawHuntGuide(v){
    const sites=visibleHuntHints();
    if(!sites.length)return;
    // Group similar directions so clusters do not stack unreadable arrows.
    const groups=new Map();
    for(const site of sites){
        const angle=Math.atan2(site.y-v.y,site.x-v.x);
        const bucket=(Math.round(angle/(Math.PI/8))+16)%16;
        const entry=groups.get(bucket)||{angle,count:0,dist:Infinity};
        const d=G.dist(v,site);
        if(d<entry.dist){entry.angle=angle;entry.dist=d}
        entry.count++;groups.set(bucket,entry);
    }
    ctx.save();ctx.fillStyle='#f37877';ctx.shadowColor='#9d3f40';ctx.shadowBlur=6;
    const vx=(v.x-cam.x)*cam.z,vy=(v.y-cam.y)*cam.z;
    for(const {angle,count} of groups.values()){
        const x=clamp(vx+Math.cos(angle)*95,22,Math.max(22,cam.w-22));
        const y=clamp(vy+Math.sin(angle)*95,34,Math.max(34,cam.h-34));
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);
        ctx.beginPath();ctx.moveTo(13,0);ctx.lineTo(-8,-8);ctx.lineTo(-4,0);ctx.lineTo(-8,8);ctx.closePath();ctx.fill();
        if(count>1){
            ctx.rotate(-angle);ctx.font='bold 10px Segoe UI';ctx.textAlign='center';ctx.fillText('×'+count,0,19);
        }
        ctx.restore();
    }
    ctx.restore();
}
function frame(now){
 const dt=clamp((now-lastFrame)/1000,0,.05);lastFrame=now;
 if(mode==='local'&&local&&(state?.phase==='playing'||state?.phase==='selecting')){
  const before=state.phase;
  if(before==='playing')G.setInput(local.players.find(p=>p.id===playerId),readInput(),++seq);
  G.tick(local,dt);state=G.snapshot(local,playerId);
  if(state.phase==='selecting')updateSelection();
  else if(before==='selecting'){gameView();lastHud=now;updateHud()}
  else if(now-lastHud>=100||state.phase==='ended'){lastHud=now;updateHud()}
 }else if(mode==='online'&&state?.phase==='playing')predictFrame(dt,now);
 else if(mode==='online'&&state?.phase==='selecting')updateSelection();
 try{sfxTick(now)}catch(_){sfxReset(true)}
 // No animation or canvas work while the menu or a background tab is hidden.
 if(!document.hidden)render(now/1000);requestAnimationFrame(frame)
}
requestAnimationFrame(frame);

// CRUCIFIX v0.2.0 — WebSocket client with HTTP fallback
const originalPoll = poll;
const originalAction = onlineAction;
let liveSocket = null;
let liveEpoch = -1;
let liveReady = false;
let liveFallback = false;
let liveInputTimer = null;
let liveConnectTimer = null;
let liveStatusAt = 0;

function stopLive() {
    clearInterval(liveInputTimer);
    clearTimeout(liveConnectTimer);
    if (liveSocket) {
        const old = liveSocket;
        liveSocket = null;
        old.close();
    }
    liveReady = false;
}

function liveApply(next, rtt) {
    const before = state?.phase;
    acceptSnapshot(next, rtt || 0);
    routeRoundView(before,true);
}

// Use the existing HTTP connection if WebSockets are unavailable.
poll = function(e) {
    if (e !== epoch || mode !== 'online') return;
    if (liveEpoch === e) {
        if (liveFallback) return originalPoll(e);
        if (liveSocket) return;
    }

    stopLive();
    liveEpoch = e;
    liveFallback = false;
    liveStatusAt = 0;

    function fallback() {
        if (e !== epoch || mode !== 'online' || liveFallback) return;
        liveFallback = true;
        stopLive();
        connection('Room ' + room + ' · HTTP', true);
        originalPoll(e);
    }

    let socket;
    try {
        socket = new WebSocket(
            server.replace(/^http/i, 'ws').replace(/\/+$/, '') + '/ws'
        );
    } catch {
        fallback();
        return;
    }
    liveSocket = socket;
    liveConnectTimer = setTimeout(() => {
        if (!liveReady) fallback();
    }, 6000);

    socket.onopen = () => {
        if (e !== epoch || socket !== liveSocket) return;
        socket.send(JSON.stringify({
            type: 'hello',
            code: room,
            token
        }));
    };

    socket.onmessage = event => {
        if (e !== epoch || socket !== liveSocket || mode !== 'online') return;
        let msg;
        try { msg = JSON.parse(event.data); } catch { return; }
        if (msg.type === 'error') {
            $('lobbyStatus').textContent = msg.error;
            if (msg.error === 'Session expired') fallback();
            return;
        }
        if (msg.type !== 'snapshot' || !msg.state) return;

        liveReady = true;
        clearTimeout(liveConnectTimer);
        const now = performance.now();
        const rtt = Number.isFinite(msg.echo) ? now - msg.echo : 0;
        liveApply(msg.state, rtt);

        if (now - liveStatusAt > 1000 || liveStatusAt === 0) {
            liveStatusAt = now;
            connection('Room ' + room + ' · LIVE · ' + Math.round(ping) + ' ms', true);
        }
    };

    socket.onclose = () => {
        if (socket === liveSocket) fallback();
    };
    socket.onerror = () => {
        if (socket === liveSocket) fallback();
    };

    let lastInputAt = 0;
    liveInputTimer = setInterval(() => {
        if (e !== epoch || mode !== 'online') {
            if (socket === liveSocket) stopLive();
            return;
        }
        if (!liveReady || socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > 16384) return;
        const now = performance.now();
        if (state?.phase !== 'playing' && now - lastInputAt < 500) return;
        lastInputAt = now;
        socket.send(JSON.stringify({
            type: 'input',
            seq: ++seq,
            input: readInput(),
            stamp: now
        }));
    }, 33);
};

onlineAction = function(path, extra = {}) {
    if (
        liveReady &&
        liveSocket?.readyState === WebSocket.OPEN &&
        liveEpoch === epoch &&
        ['/api/start', '/api/reset'].includes(path)
    ) {
        liveSocket.send(JSON.stringify({
            type: 'action',
            action: path.split('/').pop(),
            fill: extra.fill === true
        }));
        return;
    }
    return originalAction(path, extra);
};

// CRUCIFIX v0.3.0 — opt-in, push-to-talk proximity voice
const VOICE_RADIUS = 300;
let voiceOn = false, voiceHeld = false, voiceMic = null;
let voiceSocket = null, voiceGeneration = 0, voiceBlocked = false;
let voiceRosterData = new Map(), voicePeers = new Map(), voiceMuted = new Set();

const voicePanel = document.createElement('div');
voicePanel.hidden = true;
voicePanel.style.cssText = 'display:flex;align-items:center;gap:8px;position:relative;';
voicePanel.innerHTML = `
<button id="voiceToggle" class="quiet" type="button">Enable voice</button>
<small id="voiceStatus" aria-live="polite"></small>
<button id="voiceResume" class="quiet" type="button" hidden>Play audio</button>
<details id="voicePeople" hidden style="position:relative">
 <summary style="cursor:pointer">Voice players</summary>
 <div id="voiceList" style="position:absolute;right:0;top:25px;z-index:18;background:#201d21;border:1px solid #554447;border-radius:6px;padding:12px;width:210px;"></div>
</details>`;
document.querySelector('.header-right').prepend(voicePanel);

function voiceAvailable() {
    return mode === 'online' && liveReady && liveSocket?.readyState === WebSocket.OPEN &&
        state?.phase === 'playing' && me()?.alive === true;
}

function voiceSend(message) {
    if (!voiceSocket || voiceSocket.readyState !== WebSocket.OPEN) return;
    if (voiceSocket.bufferedAmount > 64000) return;
    voiceSocket.send(JSON.stringify(message));
}

function voiceTrack() {
    return voiceMic?.getAudioTracks()[0] || null;
}

function voiceDistance(id) {
    const a = me(), b = state?.players.find(p => p.id === id);
    return a?.alive && b?.alive ? G.dist(a, b) : Infinity;
}

function voiceDrop(id) {
    const peer = voicePeers.get(id);
    if (!peer) return;
    voicePeers.delete(id);
    peer.pc.close();
    peer.audio.pause();
    peer.audio.srcObject = null;
    peer.audio.remove();
}

function voiceUpdateMedia() {
    const eligible = voiceOn && voiceAvailable() && liveSocket === voiceSocket;
    const track = voiceTrack();
    if (track) track.enabled = !!(eligible && voiceHeld && !document.hidden);

    for (const [id, peer] of voicePeers) {
        const d = eligible ? voiceDistance(id) : Infinity;
        const inRange = d < VOICE_RADIUS;
        const audible = inRange && !voiceMuted.has(id);
        peer.audio.muted = !audible;
        peer.audio.volume = audible ? Math.max(0, 1 - d / VOICE_RADIUS) : 0;

        // Sender also stops transmitting to each out-of-range peer.
        const outgoing = eligible && inRange && track?.enabled ? track : null;
        if (peer.sender && peer.assigned !== outgoing) {
            peer.assigned = outgoing;
            peer.sender.replaceTrack(outgoing).catch(() => {
                if (peer.assigned === outgoing) peer.assigned = undefined;
            });
        }
    }
}

function voiceStatusText() {
    const status = voiceOn
        ? voiceHeld && voiceTrack() ? 'TRANSMITTING'
        : voiceTrack() ? 'Hold V to talk' : 'Listen only'
        : '';
    if ($('voiceStatus').textContent !== status) $('voiceStatus').textContent = status;
    $('voiceStatus').style.color = voiceHeld && voiceTrack() ? '#96c59b' : '#9c989c';
    const toggleLabel = voiceOn ? 'Disable voice' : 'Enable voice';
    if ($('voiceToggle').textContent !== toggleLabel) $('voiceToggle').textContent = toggleLabel;
    $('voicePeople').hidden = !voiceOn;
    $('voiceResume').hidden = !voiceBlocked || !voiceOn;
}

function voiceList() {
    const list = $('voiceList');
    list.replaceChildren();
    if (!voiceRosterData.size) {
        list.textContent = 'No nearby voice-enabled players.';
        return;
    }
    for (const data of voiceRosterData.values()) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:6px;margin:6px 0;';
        const label = document.createElement('span');
        const peer = voicePeers.get(data.id);
        const connection = peer?.pc.connectionState || 'new';
        label.textContent = data.name + (connection === 'connected' ? '' : connection === 'failed' ? ' · unavailable' : ' · connecting');
        label.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiet';
        button.style.padding = '4px 8px';
        button.textContent = voiceMuted.has(data.id) ? 'Unmute' : 'Mute';
        button.onclick = () => {
            if (voiceMuted.has(data.id)) voiceMuted.delete(data.id);
            else voiceMuted.add(data.id);
            voiceUpdateMedia();
            voiceList();
        };
        row.append(label, button);
        list.append(row);
    }
}

function voicePeer(data) {
    const old = voicePeers.get(data.id);
    if (old?.link === data.link) return old;
    if (old) voiceDrop(data.id);

    const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.playsInline = true;
    audio.muted = true;
    audio.volume = 0;
    audio.hidden = true;
    document.body.append(audio);

    const peer = {
        pc, audio, link: data.link, id: data.id, sender: null,
        assigned: undefined, candidates: [], chain: Promise.resolve()
    };
    voicePeers.set(data.id, peer);

    pc.onicecandidate = event => {
        if (event.candidate && voicePeers.get(data.id) === peer) {
            voiceSend({
                type: 'voice:signal', to: data.id,
                link: data.link, candidate: event.candidate.toJSON()
            });
        }
    };
    pc.onconnectionstatechange = () => { if (voicePeers.get(data.id) === peer) voiceList(); };
    pc.ontrack = event => {
        if (voicePeers.get(data.id) !== peer) return;
        audio.srcObject = event.streams[0] || new MediaStream([event.track]);
        voiceUpdateMedia();
        audio.play().catch(() => {
            voiceBlocked = true;
            voiceStatusText();
        });
    };
    return peer;
}

async function voiceOffer(data) {
    const peer = voicePeer(data);
    try {
        peer.sender = peer.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
        await peer.pc.setLocalDescription(await peer.pc.createOffer());
        if (voicePeers.get(data.id) !== peer) return;
        voiceSend({
            type: 'voice:signal', to: data.id,
            link: data.link, description: peer.pc.localDescription.toJSON()
        });
        voiceUpdateMedia();
    } catch (e) {
        console.warn('Voice offer failed:', e.message);
    }
}

function voiceAcceptRoster(peers) {
    const next = new Map(peers.map(p => [p.id, p]));
    const before = [...voiceRosterData.values()].map(p => p.link).sort().join('|');
    const after = peers.map(p => p.link).sort().join('|');
    voiceRosterData = next;

    for (const [id, peer] of voicePeers) {
        if (next.get(id)?.link !== peer.link) voiceDrop(id);
    }
    for (const data of peers) {
        // Only one peer initiates; avoids simultaneous offers.
        if (!voicePeers.has(data.id) && playerId < data.id) {
            voiceOffer(data);
        }
    }
    if (before !== after) voiceList();
    voiceUpdateMedia();
}

function voiceSignal(msg) {
    const data = voiceRosterData.get(msg.from);
    if (!data || data.link !== msg.link) return;
    const peer = voicePeer(data);

    peer.chain = peer.chain.then(async () => {
        if (voicePeers.get(data.id) !== peer) return;
        if (msg.description) {
            await peer.pc.setRemoteDescription(msg.description);
            for (const candidate of peer.candidates) {
                try { await peer.pc.addIceCandidate(candidate); } catch {}
            }
            peer.candidates = [];

            if (msg.description.type === 'offer') {
                const transceiver = peer.pc.getTransceivers().find(t =>
                    t.receiver.track.kind === 'audio'
                );
                if (!transceiver) return;
                transceiver.direction = 'sendrecv';
                peer.sender = transceiver.sender;
                await peer.pc.setLocalDescription(await peer.pc.createAnswer());
                if (voicePeers.get(data.id) !== peer) return;
                voiceSend({
                    type: 'voice:signal', to: data.id, link: data.link,
                    description: peer.pc.localDescription.toJSON()
                });
            }
            voiceUpdateMedia();

        } else if (msg.candidate) {
            if (peer.pc.remoteDescription) {
                await peer.pc.addIceCandidate(msg.candidate);
            } else if (peer.candidates.length < 50) {
                peer.candidates.push(msg.candidate);
            }
        }
    }).catch(e => console.warn('Voice connection:', e.message));
}

function voiceMessage(event) {
    if (!voiceOn || !voiceAvailable() || event.target !== voiceSocket) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === 'voice:peers' && Array.isArray(msg.peers)) {
        voiceAcceptRoster(msg.peers);
    } else if (msg.type === 'voice:signal') {
        voiceSignal(msg);
    } else if (msg.type === 'voice:error') {
        voiceDisable();
    }
}

function voiceDisable() {
    voiceGeneration++;
    voiceHeld = false;
    voiceOn = false;
    voiceBlocked = false;
    if (voiceMic) {
        for (const track of voiceMic.getTracks()) track.stop();
        voiceMic = null;
    }
    voiceSend({ type: 'voice:enable', enabled: false });
    voiceSocket?.removeEventListener('message', voiceMessage);
    voiceSocket = null;
    for (const id of [...voicePeers.keys()]) voiceDrop(id);
    voiceRosterData.clear();
    voiceMuted.clear();
    voiceList();
    voiceStatusText();
}

async function voiceEnable() {
    if (!voiceAvailable()) return;
    if (voiceOn) { voiceDisable(); return; }
    if (!window.RTCPeerConnection || !navigator.mediaDevices) {
        alert('Voice chat requires a supported HTTPS browser.');
        return;
    }
    const generation = ++voiceGeneration;
    voiceOn = true;
    voiceSocket = liveSocket;
    voiceSocket.addEventListener('message', voiceMessage);
    voiceSend({ type: 'voice:enable', enabled: true });
    voiceStatusText();
    voiceList();

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: false,
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        if (generation !== voiceGeneration || !voiceAvailable() || !voiceOn) {
            stream.getTracks().forEach(t => t.stop());
            return;
        }
        voiceMic = stream;
        voiceMic.getAudioTracks().forEach(t => { t.enabled = false; });
    } catch {
        // The player can still listen if microphone permission is declined.
    }
    voiceUpdateMedia();
    voiceStatusText();
}

$('voiceToggle').onclick = voiceEnable;
$('voiceResume').onclick = async () => {
    voiceBlocked = false;
    for (const peer of voicePeers.values()) {
        try { await peer.audio.play(); } catch { voiceBlocked = true; }
    }
    voiceStatusText();
};

window.addEventListener('keydown', e => {
    if (e.key.toLowerCase() !== 'v' || !voiceOn || !voiceAvailable() ||
        e.target.matches('input,textarea,select')) return;
    e.preventDefault();
    voiceHeld = true;
    voiceUpdateMedia();
    voiceStatusText();
});
function voiceRelease() {
    voiceHeld = false;
    voiceUpdateMedia();
    voiceStatusText();
}
window.addEventListener('keyup', e => {
    if (e.key.toLowerCase() === 'v') voiceRelease();
});
window.addEventListener('blur', voiceRelease);
document.addEventListener('visibilitychange', voiceRelease);
window.addEventListener('pagehide', voiceDisable);

setInterval(() => {
    const available = voiceAvailable();
    voicePanel.hidden = !available;
    if (voiceOn && (!available || liveSocket !== voiceSocket)) {
        voiceDisable();
    }
    if (voiceOn) {
        voiceUpdateMedia();
        voiceStatusText();
    }
}, 50);

// CRUCIFIX v0.4.0 — public room browser
$('create').insertAdjacentHTML('beforebegin', `
    <label>Room visibility
        <select id="roomVisibility">
            <option value="private">Private — join with a code</option>
            <option value="public">Public — anyone can join</option>
        </select>
    </label>
`);

$('onlineFields').insertAdjacentHTML('beforeend', `
    <div style="border-top:1px solid #504449;margin-top:22px;padding-top:16px">
        <div style="display:flex;align-items:center;justify-content:space-between">
            <b>Public games</b>
            <button id="refreshRooms" class="quiet">Refresh</button>
        </div>
        <p id="publicStatus" class="hint" role="status">Loading rooms…</p>
        <div id="publicRooms" style="max-height:210px;overflow:auto"></div>
        <p class="hint">Only waiting rooms with open seats are listed.</p>
    </div>
`);

$('lobbyList').insertAdjacentHTML('beforebegin', `
    <div id="lobbyVisibilityLabel" class="eyebrow"></div>
    <label id="lobbyVisibilityField" hidden>Room visibility
        <select id="lobbyVisibility">
            <option value="private">Private — code only</option>
            <option value="public">Public — listed for everyone</option>
        </select>
    </label>
    <p id="publicVoiceNotice" class="hint" hidden>
        Public room: voice chat is optional and connects directly to other
        players. Enable it only with people you trust.
    </p>
`);

const roomsOldRequest = request;
let joiningPublic = false;

request = function(path, data, base = server) {
    if (path === '/api/create') {
        data = { ...data, visibility: $('roomVisibility').value };
    }
    if (path === '/api/join' && joiningPublic) {
        data = { ...data, publicOnly: true };
    }
    return roomsOldRequest(path, data, base);
};

function roomsMenuOpen() {
    return !$('setup').hidden && !$('onlineFields').hidden;
}
function roomsServer() {
    return ($('server').value.trim() || defaultServer()).replace(/\/+$/, '');
}

let roomsLoading = false;

async function refreshPublicRooms() {
    if (!roomsMenuOpen() || roomsLoading || $('join').disabled) return;

    const base = roomsServer();
    roomsLoading = true;
    $('refreshRooms').disabled = true;
    try {
        const response = await fetch(base + '/api/rooms', {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: '{}',
            signal: AbortSignal.timeout(65000)
        });
        const result = await response.json();

        if (!roomsMenuOpen() || base !== roomsServer()) return;
        if (!response.ok || !Array.isArray(result.rooms))
            throw Error('Could not load rooms.');

        $('publicRooms').replaceChildren();
        $('publicStatus').textContent = result.rooms.length
            ? result.rooms.length + ' available room(s)'
            : 'No public rooms yet. Create one!';

        for (const r of result.rooms) {
            const row = document.createElement('div');
            row.className = 'lobby-player';
            row.style.alignItems = 'center';
            row.style.gap = '12px';

            const label = document.createElement('div');
            label.style.overflowWrap = 'anywhere';
            const title = document.createElement('b');
            title.textContent = r.host + "'s room";
            const seats = document.createElement('div');
            seats.style.color = 'var(--muted)';
            seats.style.fontSize = '12px';
            seats.textContent = r.players + ' / ' + r.max + ' players';
            label.append(title, seats);

            const button = document.createElement('button');
            button.className = 'secondary';
            button.style.padding = '8px 14px';
            button.textContent = 'Join';
            button.onclick = async () => {
                if ($('join').disabled || base !== roomsServer()) return;
                $('roomCode').value = r.code;
                joiningPublic = true;
                try { await enterOnline(false); }
                finally { joiningPublic = false; }
                if (roomsMenuOpen()) refreshPublicRooms();
            };

            row.append(label, button);
            $('publicRooms').append(row);
        }
    } catch {
        if (roomsMenuOpen() && base === roomsServer()) {
            $('publicRooms').replaceChildren();
            $('publicStatus').textContent =
                'Room list unavailable. Check the server and try again.';
        }
    } finally {
        roomsLoading = false;
        $('refreshRooms').disabled = false;
    }
}

$('refreshRooms').onclick = refreshPublicRooms;
$('server').addEventListener('change', () => {
    $('publicRooms').replaceChildren();
    $('publicStatus').textContent = 'Loading rooms…';
    refreshPublicRooms();
});

const roomsOldSetup = setup;
setup = function(type) {
    roomsOldSetup(type);
    if (type === 'online') {
        $('setupDesc').textContent = 'Create a room, join by code, or browse public games.';
        $('publicRooms').replaceChildren();
        $('publicStatus').textContent = 'Loading rooms…';
        refreshPublicRooms();
    }
};
setInterval(refreshPublicRooms, 5000);

const roomsOldRenderLobby = renderLobby;
let changingVisibility = false;

renderLobby = function() {
    roomsOldRenderLobby();
    if (!state || state.phase !== 'lobby') return;
    const visibility = state.visibility || 'private';

    $('lobbyVisibilityLabel').textContent =
        visibility === 'public' ? 'PUBLIC ROOM' : 'PRIVATE ROOM';
    $('publicVoiceNotice').hidden = visibility !== 'public';
    $('lobbyVisibilityField').hidden =
        state.host !== playerId || !state.visibility;
    if (!changingVisibility) $('lobbyVisibility').value = visibility;
};

$('lobbyVisibility').onchange = async () => {
    if (changingVisibility || state?.phase !== 'lobby' ||
        state.host !== playerId) return;

    const currentEpoch = epoch;
    changingVisibility = true;
    $('lobbyVisibility').disabled = true;
    try {
        await request('/api/visibility', {
            code: room,
            token,
            visibility: $('lobbyVisibility').value
        });
    } catch (e) {
        if (epoch === currentEpoch) $('lobbyStatus').textContent = e.message;
    } finally {
        changingVisibility = false;
        $('lobbyVisibility').disabled = false;
        if (epoch === currentEpoch) renderLobby();
    }
};

// CRUCIFIX v0.5.0 — account and cosmetic shop UI
const accountBase = ['localhost','127.0.0.1'].includes(location.hostname)
    ? location.origin : 'https://crucifix-server.onrender.com';

document.querySelector('.actions').insertAdjacentHTML('beforeend', `
    <button id="accountOpen" class="secondary">Account</button>
    <button id="shopOpen" class="secondary">Shop <span id="rubyBalance">◆</span></button>
`);
$('app').insertAdjacentHTML('beforeend', `
    <section id="accountOverlay" class="overlay" hidden>
      <div class="dialog" style="width:min(560px,100%)">
        <button id="accountClose" class="close" aria-label="Close">×</button>
        <div class="eyebrow">YOUR ACCOUNT</div>
        <h2 id="accountTitle">Sign in</h2>
        <p id="accountStatus" role="status" class="hint"></p>
        <div id="accountLogin">
          <label>Username<input id="accountUser" maxlength="18" autocomplete="username"></label>
          <label>Password<input id="accountPassword" type="password" maxlength="128" autocomplete="current-password"></label>
          <button id="accountSignIn" class="primary full">Sign in</button>
          <button id="accountRegister" class="secondary full">Create account</button>
          <p class="hint">Use a unique password with at least 12 characters.
          New accounts get 100 rubies. No email or password recovery yet.</p>
        </div>
        <div id="accountHome" hidden>
          <div id="accountBalance" style="color:#e78c98;font-size:23px;margin:12px 0"></div>
          <p class="hint">Earn 10 rubies for finishing an eligible online match,
          or 20 for winning. At least two signed-in players and 60 seconds
          of play are required. Practice does not award rubies.</p>
          <div id="accountItems"></div>
          <button id="accountLogout" class="quiet full">Sign out</button>
        </div>
      </div>
    </section>
`);
$('resultReason').insertAdjacentHTML('afterend',
    '<p id="rubyReward" style="color:#e78c98" hidden></p>');

let accountAuth = '', accountData = null, accountCatalog = {}, accountBusy = false;
try { accountAuth = sessionStorage.getItem('crucifix-auth') || ''; } catch {}

function accountClear() {
    accountAuth = '';
    accountData = null;
    accountCatalog = {};
    try { sessionStorage.removeItem('crucifix-auth'); } catch {}
}

async function accountCall(action, data = {}) {
    const response = await fetch(accountBase + '/api/account/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ ...data, auth: accountAuth }),
        signal: AbortSignal.timeout(65000), redirect: 'error'
    });
    const result = await response.json();
    if (!response.ok || result.error) {
        if (response.status === 401 && !['login','register'].includes(action)) accountClear();
        throw Error(result.error || 'Account server unavailable.');
    }
    return result;
}

function accountRender() {
    $('accountOpen').textContent = accountData?.username || 'Account';
    $('rubyBalance').textContent = accountData ? '◆ ' + accountData.rubies : '◆';
    $('accountTitle').textContent = accountData ? 'Cosmetic shop' : 'Sign in';
    $('accountLogin').hidden = !!accountData;
    $('accountHome').hidden = !accountData;
    for (const id of ['accountSignIn','accountRegister','accountLogout'])
        $(id).disabled = accountBusy;
    if (!accountData) return;

    $('accountBalance').textContent = '◆ ' + accountData.rubies + ' rubies';
    const list = $('accountItems');
    list.replaceChildren();

    for (const kind of ['avatar','scythe']) {
        const heading = document.createElement('h3');
        heading.textContent = kind === 'avatar' ? 'Avatar items' : 'Scythes';
        list.append(heading);

        const items = [['default', {
            name: kind === 'avatar' ? 'Classic Hood' : 'Classic Scythe',
            kind, cost: 0, color: '#b8afb1'
        }], ...Object.entries(accountCatalog).filter(([,v]) => v.kind === kind)];

        for (const [id, item] of items) {
            const owned = id === 'default' || accountData.owned.includes(id);
            const equipped = accountData[kind] === id;
            const row = document.createElement('div');
            row.className = 'lobby-player';
            row.style.cssText = 'align-items:center;gap:12px';

            const preview = document.createElement('div');
            preview.style.cssText = 'width:38px;height:38px;flex-shrink:0;border:1px solid currentColor;border-radius:6px;display:grid;place-items:center;background:#141316;font-size:24px';
            preview.style.color = item.color;
            preview.textContent = kind === 'avatar' ? '◉' : '☾';

            const description = document.createElement('div');
            description.style.flex = '1';
            const title = document.createElement('b');
            title.textContent = item.name;
            const price = document.createElement('div');
            price.style.cssText = 'font-size:12px;color:#c499a0;margin-top:3px';
            price.textContent = owned ? (equipped ? 'Equipped' : 'Owned') : '◆ ' + item.cost;
            description.append(title, price);

            const button = document.createElement('button');
            button.className = owned ? 'secondary' : 'primary';
            button.style.padding = '8px 12px';
            button.textContent = equipped ? 'Equipped' : owned ? 'Equip' : 'Buy';
            button.disabled = accountBusy || equipped || (!owned && accountData.rubies < item.cost);
            button.onclick = () => accountAction(owned ? 'equip' : 'buy', { item: id, kind });

            row.append(preview, description, button);
            list.append(row);
        }
    }
}

async function accountAction(action, data = {}) {
    if (accountBusy) return;
    accountBusy = true;
    $('accountStatus').textContent = 'Connecting…';
    accountRender();
    try {
        const result = await accountCall(action, data);
        if (result.auth) {
            accountAuth = result.auth;
            try { sessionStorage.setItem('crucifix-auth', accountAuth); } catch {}
        }
        if (action === 'logout') accountClear();
        else {
            accountData = result.profile;
            accountCatalog = result.items;
            if (accountData) $('name').value = accountData.username;
        }
        $('accountStatus').textContent = action === 'buy' ? 'Item purchased.'
            : action === 'equip' ? 'Item equipped.' : '';
    } catch (e) {
        if (action === 'logout') accountClear();
        $('accountStatus').textContent = e.message;
    } finally {
        accountBusy = false;
        $('accountPassword').value = '';
        accountRender();
    }
}

function openAccount() {
    show('accountOverlay');
    $('accountStatus').textContent = '';
    accountRender();
    if (accountAuth) accountAction('me');
}
$('accountOpen').onclick = $('shopOpen').onclick = openAccount;
$('accountClose').onclick = () => show('accountOverlay', false);
$('accountSignIn').onclick = () => accountAction('login', {
    username: $('accountUser').value, password: $('accountPassword').value
});
$('accountRegister').onclick = () => accountAction('register', {
    username: $('accountUser').value, password: $('accountPassword').value
});
$('accountLogout').onclick = () => accountAction('logout');
$('accountPassword').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('accountSignIn').click();
});

// Never forward account credentials to a custom multiplayer server.
const accountOldRequest = request;
request = function(path, data, base = server) {
    if (accountAuth && base === accountBase && ['/api/create','/api/join'].includes(path))
        data = { ...data, accountAuth };
    return accountOldRequest(path, data, base);
};

const accountOldSetup = setup;
setup = function(type) {
    accountOldSetup(type);
    if (accountData) $('name').value = accountData.username;
};

// Original cosmetic overlays, no changes to hitboxes or roles.
const cosmeticColors = {
    crimson:'#b95260', frost:'#83c9e7', royal:'#a68ade',
    ember:'#ff9261', spectral:'#7de9bf', obsidian:'#b08cf1'
};
const accountOldDrawPlayer = drawPlayer;
drawPlayer = function(c, p, view, time) {
    accountOldDrawPlayer(c, p, view, time);
    if (!p.alive) return;
    const localCosmetics = mode === 'local' && p.id === playerId ? accountData : null;
    const avatar = localCosmetics?.avatar || p.avatar;
    const scythe = localCosmetics?.scythe || p.scythe;
    if (!Object.hasOwn(cosmeticColors, avatar) &&
        !(state.revealed && p.killer && Object.hasOwn(cosmeticColors, scythe))) return;

    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.angle + Math.PI / 2);
    if (Object.hasOwn(cosmeticColors, avatar)) {
        c.fillStyle = cosmeticColors[avatar];
        c.beginPath();
        c.ellipse(0, -6, 9, 10, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#d2c8bc';
        c.fillRect(-5, -12, 10, 4);
    }
    if (state.revealed && p.killer && Object.hasOwn(cosmeticColors, scythe)) {
        c.fillStyle = c.shadowColor = cosmeticColors[scythe];
        c.shadowBlur = 12;
        c.beginPath();
        c.moveTo(17,-27);
        c.quadraticCurveTo(0,-40,-14,-24);
        c.quadraticCurveTo(2,-32,17,-16);
        c.closePath();
        c.fill();
    }
    c.restore();
};

const accountOldHud = updateHud;
updateHud = function() {
    accountOldHud();
    const reward = state?.phase === 'ended' ? state.rubyReward : null;
    $('rubyReward').hidden = !reward;
    if (reward) {
        $('rubyReward').textContent = reward.status === 'paid' ? '+' + reward.amount + ' rubies'
            : reward.status === 'failed' ? 'Reward could not be saved.' : 'Saving ruby reward…';
        if (reward.status === 'paid' && accountData && mode === 'online' && server === accountBase) {
            accountData.rubies = reward.balance;
            $('rubyBalance').textContent = '◆ ' + accountData.rubies;
        }
    }
};
accountRender();
if (accountAuth) accountAction('me');

// CRUCIFIX v0.5.1 — lock signed-in display names
function lockAccountName() {
    const input = $('name');
    const username = accountData?.username;
    input.readOnly = !!username;
    input.title = username ? 'Your account username cannot be changed here.' : '';
    if (username) input.value = username;
}

const nameLockOldSetup = setup;
setup = function(type) {
    nameLockOldSetup(type);
    lockAccountName();
};

const nameLockOldRender = accountRender;
accountRender = function() {
    nameLockOldRender();
    lockAccountName();
};

const nameLockOldName = name;
name = function() {
    if (accountData?.username) {
        lockAccountName();
        return accountData.username;
    }
    return nameLockOldName();
};

lockAccountName();

// CRUCIFIX v0.6.0 — expanded map HUD
map.width = 230;
map.height = Math.round(map.width * G.R / G.C);
$('keyIcons').style.cssText =
    'display:grid;grid-template-columns:repeat(5,23px);gap:4px;align-items:center;font-size:17px';
const mapHudOld = updateHud;
updateHud = function() {
    mapHudOld();
    const count = $('keyIcons').querySelector('span');
    if (count) {
        count.style.gridColumn = '1 / -1';
        count.style.marginLeft = '0';
    }
};
const mapRules = document.querySelectorAll('.rules article p');
if (mapRules[1])
    mapRules[1].textContent = 'Survive the first hit with three seconds of protection and a brief speed boost. The revealed killer emits red mist and runs longer. Each kill reveals survivors for six seconds; in the final five minutes, the killer also tracks survivors for five seconds every thirty seconds.';
if (mapRules[2])
    mapRules[2].textContent =
        'Hold E for one second to open or close doors, or five seconds to recover each of ten key fragments. Key signals appear every three minutes. Aim and throw the unlocked crucifix at the revealed killer.';


// CRUCIFIX v0.7.0 — collection progress and key signal countdown
$('objectiveText').insertAdjacentHTML('afterend',
    '<div id="keySignal" hidden style="margin-top:9px;color:#e3b576;font-size:10px;font-weight:600;letter-spacing:.3px"></div>'+
    '<div id="huntSignal" hidden style="margin-top:9px;color:#f37877;font-size:10px;font-weight:700;letter-spacing:.3px"></div>');
function updateKeyHud(p){
    const active=state?.phase==='playing'&&state.role==='survivor'&&p?.alive;
    const signal=$('keySignal'),hint=state?.keyHint;
    signal.hidden=!active||!hint||state.found>=G.PARTS;
    if(!signal.hidden){
        if(hint.seconds>0)signal.textContent='KEY SIGNAL · '+Math.ceil(hint.seconds)+'s';
        else if(hint.next!==null){
            const sec=Math.max(0,Math.ceil(hint.next));
            signal.textContent='NEXT SIGNAL · '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
        }else signal.textContent='NO MORE SIGNALS';
    }
    const hunt=$('huntSignal'),tracking=state?.huntHint;
    hunt.hidden=state?.phase!=='playing'||state.role!=='killer'||!p?.alive||!(tracking?.seconds>0);
    if(!hunt.hidden){
        const periodic=tracking.periodicSeconds>0;
        hunt.textContent=(periodic?'FINAL HUNT · ':'HUNT SIGNAL · ')+
            Math.ceil(periodic?tracking.periodicSeconds:tracking.seconds)+'s';
    }
    const progress=state?.collection;
    if(active&&progress&&held('e')&&!p.moving){
        const left=Math.max(0,progress.required-progress.elapsed);
        const percent=Math.round(clamp(progress.elapsed/progress.required,0,1)*100);
        $('prompt').innerHTML=
            '<div style="text-align:center">COLLECTING · '+left.toFixed(1)+'s</div>'+
            '<div role="progressbar" aria-label="Collecting key fragment" aria-valuenow="'+percent+'" aria-valuemin="0" aria-valuemax="100" style="height:5px;width:180px;background:#51403b;border-radius:4px;overflow:hidden;margin-top:8px">'+
            '<div style="height:100%;width:'+percent+'%;background:#e8bc79"></div></div>';
    }
}
function updateDoorHud(p){
    const action=state?.doorAction;
    if(state?.phase!=='playing'||!p?.alive||!action)return;
    if(action.latched&&held('e')){
        $('prompt').textContent='DOOR '+(action.closed?'CLOSED':'OPEN')+' · Release E';return;
    }
    if(action.blocked){$('prompt').textContent='DOOR BLOCKED · Clear the doorway';return}
    const verb=action.closed?'Open':'Close';
    if(held('e')&&!p.moving){
        const left=Math.max(0,action.required-action.elapsed);
        const percent=Math.round(clamp(action.elapsed/action.required,0,1)*100);
        $('prompt').innerHTML=
            '<div style="text-align:center">'+(action.closed?'OPENING':'CLOSING')+' DOOR · '+left.toFixed(1)+'s</div>'+
            '<div role="progressbar" aria-label="'+verb+' door" aria-valuenow="'+percent+'" aria-valuemin="0" aria-valuemax="100" style="height:5px;width:180px;background:#51403b;border-radius:4px;overflow:hidden;margin-top:8px">'+
            '<div style="height:100%;width:'+percent+'%;background:#c9a477"></div></div>';
    }else $('prompt').textContent='HOLD E · '+verb+' door (1s)';
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)cleanInput()});


// CRUCIFIX v0.8.0 — control labels
const balanceControls=document.querySelector('.controls div');
if(balanceControls)balanceControls.innerHTML=
    '<kbd>WASD</kbd> Move <kbd>SHIFT</kbd> Sprint <kbd>HOLD E</kbd> Collect / Doors <kbd>CLICK</kbd> Attack / throw <kbd>RIGHT CLICK</kbd> Dash';

// CRUCIFIX v0.9.1 — original procedural game audio (no external sound files).
const SFX_CONTEXT=window.AudioContext||window.webkitAudioContext;
let sfxEnabled=true;
try{sfxEnabled=localStorage.getItem('crucifix.sfx')!=='off'}catch(_){}
let sfxCtx=null,sfxMaster=null,sfxNoise=null,sfxAmbient=null,sfxLast=null;
let sfxResuming=false,sfxDangerAt=0;
const sfxSources=new Set(),sfxSteps=new Map();
$('connection').insertAdjacentHTML('afterend',
    '<button id="sfxToggle" class="quiet" type="button" aria-label="Toggle game sound" aria-pressed="true" title="Game effects and ambience (voice chat unaffected)">Sound on</button>');
function sfxLabel(){
    const b=$('sfxToggle');
    b.disabled=!SFX_CONTEXT;
    b.textContent=!SFX_CONTEXT?'Sound unavailable':sfxEnabled?'Sound on':'Sound off';
    b.setAttribute?.('aria-pressed',String(!!SFX_CONTEXT&&sfxEnabled));
}
function sfxMasterGain(){
    if(!sfxCtx||!sfxMaster)return;
    const gain=sfxEnabled&&!document.hidden?0.68:0;
    sfxMaster.gain.cancelScheduledValues(sfxCtx.currentTime);
    sfxMaster.gain.setValueAtTime(gain,sfxCtx.currentTime);
}
function sfxUnlock(){
    if(!sfxEnabled||!SFX_CONTEXT)return;
    try{
        if(!sfxCtx||sfxCtx.state==='closed'){
            sfxCtx=new SFX_CONTEXT();sfxMaster=sfxCtx.createGain();
            const limiter=sfxCtx.createDynamicsCompressor();
            limiter.threshold.value=-16;limiter.knee.value=18;
            limiter.ratio.value=5;limiter.attack.value=.006;limiter.release.value=.15;
            sfxMaster.connect(limiter);limiter.connect(sfxCtx.destination);
            sfxMasterGain();
            sfxNoise=sfxCtx.createBuffer(1,Math.ceil(sfxCtx.sampleRate*3),sfxCtx.sampleRate);
            const data=sfxNoise.getChannelData(0);
            for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        }
        if(sfxCtx.state!=='running'&&sfxCtx.state!=='closed'&&!sfxResuming){
            sfxResuming=true;
            Promise.resolve(sfxCtx.resume()).catch(()=>{}).finally(()=>{sfxResuming=false});
        }
    }catch(_){/* Audio is optional; never interrupt gameplay. */}
}
function sfxReady(){return !!(sfxEnabled&&!document.hidden&&sfxCtx?.state==='running'&&sfxMaster&&sfxNoise)}
function sfxConnect(source,filter,volume,duration,pan,delay=0){
    const c=sfxCtx,t=c.currentTime+Math.max(0,delay),gain=c.createGain();
    let panner=null;
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.linearRampToValueAtTime(Math.max(.0002,volume),t+Math.min(.018,duration*.18));
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    if(filter){source.connect(filter);filter.connect(gain)}else source.connect(gain);
    if(c.createStereoPanner){
        panner=c.createStereoPanner();panner.pan.value=clamp(pan,-1,1);
        gain.connect(panner);panner.connect(sfxMaster);
    }else gain.connect(sfxMaster);
    sfxSources.add(source);
    source.onended=()=>{
        sfxSources.delete(source);
        for(const n of [source,filter,gain,panner])try{n?.disconnect()}catch(_){}
    };
    return t;
}
function sfxTone(type,from,to,duration,volume,pan=0,delay=0){
    if(!sfxReady()||volume<.001||sfxSources.size>=48)return;
    const c=sfxCtx,osc=c.createOscillator(),t=c.currentTime+Math.max(0,delay);
    osc.type=type;osc.frequency.setValueAtTime(Math.max(20,from),t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20,to),t+duration);
    const start=sfxConnect(osc,null,volume,duration,pan,delay);
    osc.start(start);osc.stop(start+duration+.01);
}
function sfxHiss(type,from,to,duration,volume,pan=0,delay=0,q=.65){
    if(!sfxReady()||volume<.001||sfxSources.size>=48)return;
    const c=sfxCtx,source=c.createBufferSource(),filter=c.createBiquadFilter();
    source.buffer=sfxNoise;filter.type=type;filter.Q.value=q;
    const t=c.currentTime+Math.max(0,delay);
    filter.frequency.setValueAtTime(Math.max(30,from),t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30,to),t+duration);
    const start=sfxConnect(source,filter,volume,duration,pan,delay);
    source.start(start,Math.random()*Math.max(0,sfxNoise.duration-duration-.03),duration+.01);
}
function sfxCue(name,level=1,pan=0){
    if(!sfxReady())return;
    const v=n=>n*clamp(level,0,1.3);
    const t=(type,a,b,d,amp,delay=0)=>sfxTone(type,a,b,d,v(amp),pan,delay);
    const h=(type,a,b,d,amp,delay=0,q=.65)=>sfxHiss(type,a,b,d,v(amp),pan,delay,q);
    switch(name){
    case 'doorOpen':
        h('bandpass',980,440,.30,.23,0,2.4);
        t('triangle',190,105,.24,.055,.025);
        h('highpass',2100,700,.075,.16,.25);break;
    case 'doorClose':
        h('bandpass',520,970,.21,.18,0,2);
        h('lowpass',720,100,.19,.38,.16);
        t('sine',87,44,.16,.14,.16);
        h('highpass',1800,800,.065,.13,.23);break;
    case 'step':
        h('bandpass',380+Math.random()*220,130,.10,.26,0,.8);
        t('sine',85+Math.random()*18,48,.065,.065);break;
    case 'swing':
        h('bandpass',680,2400,.19,.36,0,1.1);h('highpass',2000,1100,.11,.14,.035);break;
    case 'dash':
        h('bandpass',300,1700,.23,.28,0,.9);h('lowpass',900,170,.28,.21,.03);break;
    case 'hurt':
        h('lowpass',950,150,.22,.38);t('triangle',110,46,.24,.17);break;
    case 'eliminated':
        h('lowpass',470,90,.52,.35);t('sine',100,36,.57,.21);break;
    case 'reveal':
        h('bandpass',210,750,.85,.29,0,1.2);t('triangle',120,43,.70,.18);break;
    case 'key':
        t('triangle',810,540,.15,.13);t('sine',1280,950,.24,.11,.06);break;
    case 'unlock':
        t('triangle',620,245,.52,.16);h('bandpass',1400,450,.42,.24,.08,1.0);break;
    case 'pickup':
        h('highpass',1600,500,.13,.20);t('triangle',720,360,.22,.14);break;
    case 'throw':
        h('bandpass',500,2400,.23,.35,0,1.1);t('sine',340,125,.20,.10);break;
    case 'land':
        h('bandpass',1200,290,.17,.27);t('triangle',660,165,.23,.12);break;
    case 'signal':
        t('sine',790,470,.18,.13);t('sine',790,470,.18,.10,.24);break;
    case 'hunt':
        t('triangle',150,62,.25,.16);t('sine',180,72,.25,.12,.31);break;
    case 'danger':
        t('sine',82,42,.13,.11);t('sine',70,39,.14,.10,.19);break;
    case 'warning':
        t('triangle',370,185,.26,.13);h('lowpass',450,110,.25,.13);break;
    case 'tick':
        t('sine',420,310,.09,.11);break;
    case 'start':
        h('lowpass',350,120,.72,.24);t('sine',89,41,.59,.13);break;
    case 'win':
        t('sine',720,305,.60,.14);h('bandpass',1600,650,.48,.15,.08,1.4);break;
    case 'loss':
        h('lowpass',500,80,.72,.30);t('triangle',105,36,.85,.16);break;
    }
}
function sfxStopAmbient(){
    if(!sfxAmbient)return;
    const a=sfxAmbient;sfxAmbient=null;
    try{a.source.stop()}catch(_){}
    for(const n of [a.source,a.filter,a.gain])try{n.disconnect()}catch(_){}
}
function sfxStartAmbient(){
    if(!sfxReady()||sfxAmbient)return;
    const c=sfxCtx,source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    source.buffer=sfxNoise;source.loop=true;filter.type='lowpass';filter.frequency.value=310;filter.Q.value=.75;
    gain.gain.setValueAtTime(0,c.currentTime);gain.gain.setTargetAtTime(.11,c.currentTime,.5);
    source.connect(filter);filter.connect(gain);gain.connect(sfxMaster);
    source.start();sfxAmbient={source,filter,gain};
}
function sfxReset(stopAll=false){
    sfxLast=null;sfxSteps.clear();sfxDangerAt=0;sfxStopAmbient();
    if(stopAll){
        for(const source of sfxSources)try{source.stop()}catch(_){}
    }
}
function sfxSpatial(p,v,max=390){
    if(!p||!v)return null;
    if(p.id===v.id)return {level:1,pan:0};
    const d=G.dist(p,v);
    if(d>=max||!worldLOS(v,p))return null;
    return {level:.68*Math.pow(1-d/max,.72),pan:clamp((p.x-v.x)/(max*.65),-1,1)};
}
function sfxAt(name,p,v,max=390,scale=1){
    const audio=sfxSpatial(p,v,max);
    if(audio)sfxCue(name,audio.level*scale,audio.pan);
}
function sfxTransitions(prev,next,v){
    if(!prev||prev.phase!=='playing'||next.phase!=='playing')return;
    const before=prev.players.find(p=>p.id===playerId),after=next.players.find(p=>p.id===playerId);
    if(before?.alive&&after){
        if(!after.alive)sfxCue('eliminated');
        else if(Number.isFinite(after.health)&&Number.isFinite(before.health)&&after.health<before.health)sfxCue('hurt');
    }
    if(!prev.revealed&&next.revealed)sfxCue('reveal',.8);
    else if(next.dead.length>prev.dead.length&&after?.alive)sfxCue('eliminated',.35);
    if(next.found>prev.found)sfxCue(next.found===G.PARTS?'unlock':'key',next.found===G.PARTS ? .9 : .56);
    // Only the role receiving a private signal hears its associated cue.
    if(after?.alive&&next.role==='survivor'&&next.keyHint?.seconds>0&&!(prev.keyHint?.seconds>0))sfxCue('signal',.72);
    if(after?.alive&&next.role==='killer'&&next.huntHint?.seconds>0&&
        (!(prev.huntHint?.seconds>0)||next.huntHint.seconds>prev.huntHint.seconds+.25||
         (next.huntHint.periodicSeconds>0&&(!(prev.huntHint?.periodicSeconds>0)||
          next.huntHint.periodicSeconds>prev.huntHint.periodicSeconds+.25))||
         (next.huntHint.killSeconds>0&&(!(prev.huntHint?.killSeconds>0)||
          next.huntHint.killSeconds>prev.huntHint.killSeconds+.25))))sfxCue('hunt',.75);
    // A closing door still makes sound on either side of its own panel;
    // other walls/doors occlude it. No sound is emitted by incomplete holds.
    if(v&&Array.isArray(prev.doors)&&Array.isArray(next.doors)&&G.doorDefs){
        for(const d of G.doorDefs){
            if(prev.doors[d.id]===next.doors[d.id])continue;
            const source=G.doorPoint(v,d),distance=G.dist(source,v),range=340;
            if(distance>=range||!G.los(v,source,next.doors,d.id))continue;
            const level=.9*Math.pow(1-distance/range,.75);
            const pan=clamp((source.x-v.x)/(range*.65),-1,1);
            sfxCue(next.doors[d.id]?'doorClose':'doorOpen',level,pan);
        }
    }
    for(const p of next.players){
        const old=prev.players.find(q=>q.id===p.id);
        if(!old||!p.alive)continue;
        // A hidden killer's scythe is audible ONLY to that killer.
        const audibleAttack=p.id===playerId&&next.role==='killer'||next.revealed&&p.killer;
        if(audibleAttack&&p.attackFx>0&&(!(old.attackFx>0)||p.attackFx>old.attackFx+.08))sfxAt('swing',p,v);
        if(next.revealed&&p.killer&&p.dashTime>0&&(!(old.dashTime>0)||p.dashTime>old.dashTime+.08))sfxAt('dash',p,v);
        if(next.role==='killer'&&p.id!==playerId&&Number.isFinite(p.health)&&Number.isFinite(old.health)&&p.health<old.health&&p.alive)sfxAt('hurt',p,v,200,.65);
    }
    const relic=next.crucifix,oldRelic=prev.crucifix;
    if(relic.holder&&oldRelic.holder!==relic.holder){
        sfxAt('pickup',next.players.find(p=>p.id===relic.holder),v,390);
    }
    if(relic.flight&&!oldRelic.flight){
        sfxAt('throw',next.players.find(p=>p.id===relic.flight.thrower)||relic,v,450);
    }
    if(!relic.flight&&oldRelic.flight&&relic.available)sfxAt('land',relic,v,450);
    if(prev.remaining>60&&next.remaining<=60)sfxCue('warning',.75);
    if(prev.remaining>10&&next.remaining<=10)sfxCue('warning',.9);
    if(next.remaining<=5&&Math.ceil(next.remaining)<Math.ceil(prev.remaining)&&next.remaining>0)sfxCue('tick',.85);
}
function sfxFootsteps(v,now){
    const aliveIds=new Set();
    for(const raw of state.players){
        if(!raw.alive)continue;
        const p=visualPlayer(raw,now);
        aliveIds.add(p.id);
        // No remote footstep tells you about a player beyond visible range.
        if(p.id!==v.id&&G.dist(p,v)>300){sfxSteps.delete(p.id);continue}
        let track=sfxSteps.get(p.id);
        if(!track){sfxSteps.set(p.id,{x:p.x,y:p.y,walk:0});continue}
        const d=Math.hypot(p.x-track.x,p.y-track.y);track.x=p.x;track.y=p.y;
        if(d>75||p.dashTime>0){track.walk=0;continue}
        if(d<.05)continue;
        track.walk+=d;
        if(track.walk>=48){
            track.walk%=48;
            sfxAt('step',p,v,300,p.id===v.id ? .64 : .52);
        }
    }
    for(const id of sfxSteps.keys())if(!aliveIds.has(id))sfxSteps.delete(id);
}
function sfxTick(now){
    if(!sfxReady()||$('game').hidden||!state||state.phase==='lobby'){if(sfxLast||sfxAmbient)sfxReset();return}
    const current=state;
    if(current.phase==='ended'){
        sfxStopAmbient();sfxSteps.clear();
        if(sfxLast?.phase==='playing')sfxCue(current.winner===(current.role==='killer'?'killer':'survivors')?'win':'loss',.85);
        sfxLast=current;return;
    }
    if(current.phase!=='playing')return;
    const v=viewer();if(!v)return;
    sfxStartAmbient();
    if(!sfxLast||sfxLast.phase!=='playing'||sfxLast.code!==current.code||sfxLast.me!==current.me||current.remaining>sfxLast.remaining+5){
        sfxSteps.clear();sfxDangerAt=0;
        if(current.remaining>G.DURATION-2)sfxCue('start',.8);
    }else if(sfxLast!==current)sfxTransitions(sfxLast,current,v);
    sfxLast=current;
    sfxFootsteps(v,now);
    // The threat pulse is restricted to a visible, already-revealed killer.
    if(current.revealed&&current.role==='survivor'&&me()?.alive&&now>=sfxDangerAt){
        const enemy=current.players.find(p=>p.killer&&p.alive);
        const nearby=enemy&&visualPlayer(enemy,now);
        if(nearby&&sfxSpatial(nearby,v,220)){sfxAt('danger',nearby,v,220,1);sfxDangerAt=now+850}
    }
}
$('sfxToggle').onclick=()=>{
    if(!SFX_CONTEXT)return;
    sfxEnabled=!sfxEnabled;
    try{localStorage.setItem('crucifix.sfx',sfxEnabled?'on':'off')}catch(_){}
    sfxReset(true);sfxLabel();sfxMasterGain();
    if(sfxEnabled){sfxUnlock();sfxCue('pickup',.35)}
};
// Browser autoplay rules permit audio after an intentional click/key press.
document.addEventListener('pointerdown',sfxUnlock,{capture:true,passive:true});
document.addEventListener('keydown',sfxUnlock,{capture:true});
document.addEventListener('visibilitychange',()=>{
    sfxMasterGain();
    if(document.hidden)sfxReset(true);
});
sfxLabel();
