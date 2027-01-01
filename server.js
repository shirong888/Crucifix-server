'use strict';
// Dependency-free authoritative multiplayer server (Node.js 18+).
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),G=require('./public/engine.js');
const rooms=new Map(),PUBLIC=path.join(__dirname,'public'),PORT=Number(process.env.PORT)||8080,MAX_ROOMS=40;
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
const rand=()=>crypto.randomBytes(18).toString('hex'),codeGen=()=>crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase();
function send(res,code,value){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':process.env.FRONTEND_ORIGIN||'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'});res.end(JSON.stringify(value))}
function err(res,msg,status=400){send(res,status,{error:msg})}
function username(v){return String(v||'Player').replace(/[\x00-\x1f\x7f]/g,'').trim().slice(0,18)||'Player'}
function roomCode(v){return String(v||'').trim().toUpperCase()}
function enter(r,name){const id=rand(),token=rand();G.addPlayer(r.game,id,username(name));r.sessions.set(token,{id,last:Date.now(),lastRequest:0});r.touched=Date.now();return {code:r.game.code,id,token,state:G.snapshot(r.game,id)}}
function remove(r,token){const s=r.sessions.get(token);if(!s)return;r.sessions.delete(token);const g=r.game,p=g.players.find(x=>x.id===s.id);if(g.phase==='playing'&&p){p.bot=true;p.input={};if(g.host===s.id)g.host=[...r.sessions.values()][0]?.id||null}else{g.players=g.players.filter(x=>x.id!==s.id);if(g.host===s.id)g.host=[...r.sessions.values()][0]?.id||null}if(!r.sessions.size)rooms.delete(g.code)}
function api(req,res,url,body){if(url==='/api/create'){if(rooms.size>=MAX_ROOMS)return err(res,'Server room limit reached.',503);let code=codeGen();while(rooms.has(code))code=codeGen();const r={game:G.create(code),sessions:new Map(),touched:Date.now()};rooms.set(code,r);return send(res,200,enter(r,body.name))}
if(url==='/api/join'){const r=rooms.get(roomCode(body.code));if(!r)return err(res,'Room not found',404);if(r.game.phase!=='lobby')return err(res,'Round already in progress.');if(r.game.players.length>=G.MAX)return err(res,'Room is full.');return send(res,200,enter(r,body.name))}
const r=rooms.get(roomCode(body.code));if(!r)return err(res,'Room not found',404);const s=r.sessions.get(body.token);if(!s)return err(res,'Session expired',403);const g=r.game;s.last=Date.now();r.touched=s.last;
if(url==='/api/sync'){const p=g.players.find(p=>p.id===s.id);if(g.phase==='playing'&&p&&body.input&&typeof body.input==='object'){G.setInput(p,body.input,body.seq);p.lastInput=Date.now()}return send(res,200,{state:G.snapshot(g,s.id)})}
if(url==='/api/leave'){remove(r,body.token);return send(res,200,{ok:true})}
if(g.host!==s.id)return err(res,'Only the host can do this.',403);
if(url==='/api/start'){if(g.phase!=='lobby')return err(res,'Round already started.');if(body.fill===true)G.fillBots(g,6);if(!G.start(g))return err(res,'At least two players are required.');return send(res,200,{state:G.snapshot(g,s.id)})}
if(url==='/api/reset'){if(g.phase!=='ended')return err(res,'Finish the round first.');const users=[...r.sessions.values()].map(s=>g.players.find(p=>p.id===s.id)).filter(Boolean);Object.assign(g,G.create(g.code));for(const p of users)G.addPlayer(g,p.id,p.name);return send(res,200,{state:G.snapshot(g,s.id)})}
return err(res,'Not found',404)}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');if(req.method==='OPTIONS')return send(res,204,{});
if(u.pathname.startsWith('/api/')){if(req.method!=='POST')return err(res,'Use POST',405);let buf='',failed=false;req.on('data',chunk=>{if(failed)return;buf+=chunk;if(buf.length>8192){failed=true;err(res,'Request too large',413);req.destroy()}});req.on('end',()=>{if(failed)return;try{const body=JSON.parse(buf||'{}');if(!body||typeof body!=='object')return err(res,'Invalid request');api(req,res,u.pathname,body)}catch(e){err(res,'Invalid request')}});return}
if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return}
const file=u.pathname==='/'?'index.html':u.pathname.slice(1);if(!['index.html','engine.js','client.js','style.css'].includes(file)){res.writeHead(404);res.end('Not found');return}const data=fs.readFileSync(path.join(PUBLIC,file));res.writeHead(200,{'Content-Type':types[path.extname(file)],'Content-Length':data.length,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data)});
let last=Date.now();setInterval(()=>{let now=Date.now(),dt=Math.min(.1,(now-last)/1000);last=now;for(const r of rooms.values()){for(const p of r.game.players)if(!p.bot&&p.lastInput&&now-p.lastInput>650)p.input={};G.tick(r.game,dt)}},1000/30).unref();
setInterval(()=>{const now=Date.now();for(const r of rooms.values())for(const [token,s] of r.sessions)if(now-s.last>90000)remove(r,token)},10000).unref();
server.listen(PORT,'0.0.0.0',()=>console.log('Crucifix server listening on http://localhost:'+PORT));
