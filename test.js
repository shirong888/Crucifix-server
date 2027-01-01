const assert=require('node:assert/strict'),G=require('./public/engine.js');
function fresh(){const g=G.create('TEST');G.addPlayer(g,'a','A');G.addPlayer(g,'b','B');G.addPlayer(g,'c','C');G.start(g,'a');return g}
let g=fresh(),[a,b,c]=g.players;assert.equal(g.remaining,720);assert.equal(G.snapshot(g,'b').players.find(p=>p.id==='a').killer,false);assert.equal(G.snapshot(g,'a').role,'killer');a.x=G.altar.x;a.y=G.altar.y;b.x=a.x+40;b.y=a.y;c.x=a.x+200;c.y=a.y;
G.setInput(a,{angle:0,dash:true},0);G.tick(g,.03);assert.equal(a.dashCd,0);
G.setInput(a,{angle:0,attack:true},1);G.tick(g,.03);assert.equal(b.alive,false);assert.equal(g.revealed,true);assert.equal(G.snapshot(g,'c').players.find(p=>p.id==='a').killer,true);
G.setInput(a,{angle:0,dash:true},2);G.tick(g,.03);assert.ok(a.dashCd>0);
for(let i=0;i<3;i++){c.x=g.keys[i].x;c.y=g.keys[i].y;G.setInput(c,{interact:true},i);G.tick(g,.03)}
assert.equal(g.found,3);assert.equal(g.crucifix.available,true);c.x=G.altar.x;c.y=G.altar.y;G.setInput(c,{interact:true},3);G.tick(g,.03);assert.equal(c.crucifix,true);
a.x=c.x+36;a.y=c.y;G.setInput(c,{attack:true,angle:0},4);G.tick(g,.03);assert.equal(g.winner,'survivors');
g=fresh();g.remaining=.01;G.tick(g,.04);assert.equal(g.winner,'survivors');
g=fresh();[a,b,c]=g.players;a.x=G.altar.x;a.y=G.altar.y;b.x=a.x+25;b.y=a.y;c.x=a.x+30;c.y=a.y;G.setInput(a,{angle:0,attack:true},1);G.tick(g,.03);a.attackCd=0;G.setInput(a,{angle:0,attack:true},2);G.tick(g,.03);assert.equal(g.winner,'killer');
g=G.create();G.addPlayer(g,'me','Tester');G.fillBots(g,6);G.start(g,'me');for(let i=0;i<18000&&g.phase==='playing';i++)G.tick(g,.04);assert.ok(g.players.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&G.free(p.x,p.y)));console.log('PASS: role privacy, reveal, dash, key fragments, crucifix victory, clock victory, killer victory, bot simulation.');
