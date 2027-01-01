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

// CRUCIFIX v0.2.0 — WebSocket transport

const { WebSocketServer, WebSocket } = require('ws');

const liveServer = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 8192,
    perMessageDeflate: false
});

function liveSend(socket, data) {
    if (socket.readyState !== WebSocket.OPEN) return;

    if (socket.bufferedAmount > 512 * 1024) {
        socket.terminate();
        return;
    }

    if (socket.bufferedAmount > 64 * 1024) return;

    socket.send(JSON.stringify(data));
}

function liveSession(socket) {
    const r = rooms.get(socket.roomCode);
    const s = r?.sessions.get(socket.roomToken);

    return s ? { r, s } : null;
}

function liveSnapshot(socket, r, s) {
    liveSend(socket, {
        type: 'snapshot',
        state: G.snapshot(r.game, s.id),
        echo: socket.echo
    });

    socket.echo = null;
}

liveServer.on('connection', (socket, req) => {

    socket.on('error', () => {});

    if (liveServer.clients.size > 400) {
        socket.close(1013, 'Server busy');
        return;
    }

    const allowed = process.env.FRONTEND_ORIGIN;
    const origin = req.headers.origin;

    if (
        allowed &&
        origin &&
        origin !== allowed &&
        origin !== 'https://' + req.headers.host &&
        origin !== 'http://' + req.headers.host
    ) {
        socket.close(1008, 'Origin not allowed');
        return;
    }

    const authTimeout = setTimeout(() => {
        if (!socket.roomToken) {
            socket.close(1008, 'Authentication required');
        }
    }, 5000);

    socket.on('close', () => clearTimeout(authTimeout));

    let rateStart = Date.now();
    let messages = 0;

    socket.on('message', raw => {

        const now = Date.now();

        if (now - rateStart >= 1000) {
            rateStart = now;
            messages = 0;
        }

        if (++messages > 90) {
            socket.close(1008, 'Too many messages');
            return;
        }

        let m;

        try {
            m = JSON.parse(raw.toString());
        } catch {
            return;
        }

        if (!m || typeof m !== 'object') return;

        if (!socket.roomToken) {

            if (m.type !== 'hello') return;
            if (typeof m.token !== 'string') return;

            socket.roomCode = roomCode(m.code);
            socket.roomToken = m.token;

            const session = liveSession(socket);

            if (!session) {
                liveSend(socket, {
                    type: 'error',
                    error: 'Session expired'
                });

                socket.close(1008, 'Session expired');
                return;
            }

            clearTimeout(authTimeout);

            session.s.last = now;

            liveSnapshot(socket, session.r, session.s);

            return;
        }

        const session = liveSession(socket);

        if (!session) {
            socket.close(1008, 'Session expired');
            return;
        }

        const { r, s } = session;

        s.last = now;

        if (m.type === 'input') {

            const p = r.game.players.find(
                p => p.id === s.id
            );

            if (
                p &&
                r.game.phase === 'playing' &&
                m.input &&
                typeof m.input === 'object' &&
                Number.isSafeInteger(m.seq) &&
                m.seq > p.lastSeq
            ) {

                const input = {
                    ...m.input,
                    attack: !!(
                        m.input.attack || p.input.attack
                    ),
                    dash: !!(
                        m.input.dash || p.input.dash
                    ),
                    interact: !!(
                        m.input.interact || p.input.interact
                    )
                };

                G.setInput(p, input, m.seq);

                p.lastInput = now;
            }

            if (Number.isFinite(m.stamp)) {
                socket.echo = m.stamp;
            }

        } else if (
            m.type === 'action' &&
            ['start', 'reset'].includes(m.action)
        ) {

            api(null, {

                writeHead(status) {
                    this.status = status;
                },

                end(body) {
                    const result = JSON.parse(body);

                    if (result.error) {
                        liveSend(socket, {
                            type: 'error',
                            error: result.error
                        });
                    } else if (result.state) {
                        liveSend(socket, {
                            type: 'snapshot',
                            state: result.state
                        });
                    }
                }

            }, '/api/' + m.action, {

                code: socket.roomCode,
                token: socket.roomToken,
                fill: m.fill === true

            });
        }
    });
});

let liveTicks = 0;

setInterval(() => {

    liveTicks++;

    for (const socket of liveServer.clients) {

        if (!socket.roomToken) continue;

        const session = liveSession(socket);

        if (!session) {
            socket.close(1008, 'Session expired');
            continue;
        }

        if (
            session.r.game.phase === 'playing' ||
            liveTicks % 5 === 0
        ) {
            liveSnapshot(
                socket,
                session.r,
                session.s
            );
        }
    }

}, 50).unref();

console.log('CRUCIFIX WebSocket transport enabled');

// CRUCIFIX v0.3.0 — Proximity voice signalling

const voiceLinkMap = new Map();
const VOICE_CONNECT_RANGE = 420;

function voiceMember(socket) {

    if (
        !socket.voiceEnabled ||
        socket.readyState !== WebSocket.OPEN
    ) return null;

    const session = liveSession(socket);

    if (
        !session ||
        session.r.game.phase !== 'playing'
    ) return null;

    const p = session.r.game.players.find(
        p => p.id === session.s.id
    );

    return p?.alive && !p.bot
        ? {
            socket,
            p,
            room: session.r.game.code
        }
        : null;
}

function voiceRoster(socket, peers) {

    const key = peers.map(
        p => p.id + ':' + p.link
    ).sort().join('|');

    const now = Date.now();

    if (
        socket.voiceRosterKey !== key ||
        now - (socket.voiceRosterAt || 0) > 1000
    ) {

        socket.voiceRosterKey = key;
        socket.voiceRosterAt = now;

        liveSend(socket, {
            type: 'voice:peers',
            peers
        });
    }
}

liveServer.on('connection', socket => {

    socket.voiceSocketId = rand();
    socket.voiceEnabled = false;

    socket.on('message', raw => {

        let msg;

        try {
            msg = JSON.parse(raw.toString());
        } catch {
            return;
        }

        if (!msg || typeof msg !== 'object') return;

        const session = liveSession(socket);

        if (!session) return;

        if (msg.type === 'voice:enable') {

            socket.voiceEnabled = msg.enabled === true;

            if (
                socket.voiceEnabled &&
                !voiceMember(socket)
            ) {

                socket.voiceEnabled = false;

                liveSend(socket, {
                    type: 'voice:error',
                    message: 'Voice is only available to living players.'
                });
            }

            socket.voiceRosterKey = null;

            if (!socket.voiceEnabled) {
                voiceRoster(socket, []);
            }

            return;
        }

        if (msg.type !== 'voice:signal') return;

        const self = voiceMember(socket);
        const link = voiceLinkMap.get(msg.link);

        if (
            !self ||
            !link ||
            !link.sockets.includes(socket)
        ) return;

        const other = voiceMember(
            link.sockets.find(s => s !== socket)
        );

        if (
            !other ||
            other.room !== self.room ||
            msg.to !== other.p.id ||
            G.dist(self.p, other.p) > VOICE_CONNECT_RANGE
        ) return;

        const out = {
            type: 'voice:signal',
            from: self.p.id,
            link: msg.link
        };

        const d = msg.description;
        const c = msg.candidate;

        if (
            d &&
            ['offer', 'answer'].includes(d.type) &&
            typeof d.sdp === 'string' &&
            d.sdp.length <= 6500
        ) {

            out.description = {
                type: d.type,
                sdp: d.sdp
            };

        } else if (
            c &&
            typeof c.candidate === 'string' &&
            c.candidate.length <= 2048
        ) {

            out.candidate = {
                candidate: c.candidate,

                sdpMid:
                    typeof c.sdpMid === 'string'
                        ? c.sdpMid.slice(0, 100)
                        : null,

                sdpMLineIndex:
                    Number.isInteger(c.sdpMLineIndex)
                        ? c.sdpMLineIndex
                        : null,

                usernameFragment:
                    typeof c.usernameFragment === 'string'
                        ? c.usernameFragment.slice(0, 100)
                        : null
            };

        } else return;

        liveSend(other.socket, out);
    });
});

setInterval(() => {

    const members = [];

    for (const socket of liveServer.clients) {

        if (!socket.voiceEnabled) continue;

        const member = voiceMember(socket);

        if (member) {

            members.push({
                ...member,
                peers: []
            });

        } else {

            socket.voiceEnabled = false;

            voiceRoster(socket, []);
        }
    }

    const old = new Map(
        [...voiceLinkMap.values()].map(l => [l.key, l])
    );

    voiceLinkMap.clear();

    for (let i = 0; i < members.length; i++) {

        for (let j = i + 1; j < members.length; j++) {

            const a = members[i];
            const b = members[j];

            if (
                a.room !== b.room ||
                a.p.id === b.p.id ||
                G.dist(a.p, b.p) > VOICE_CONNECT_RANGE
            ) continue;

            const key = [
                a.socket.voiceSocketId,
                b.socket.voiceSocketId
            ].sort().join(':');

            const link = old.get(key) || {
                key,
                id: rand(),
                sockets: [a.socket, b.socket]
            };

            voiceLinkMap.set(link.id, link);

            a.peers.push({
                id: b.p.id,
                name: b.p.name,
                link: link.id
            });

            b.peers.push({
                id: a.p.id,
                name: a.p.name,
                link: link.id
            });
        }
    }

    for (const m of members) {
        voiceRoster(m.socket, m.peers);
    }

}, 150).unref();

// CRUCIFIX v0.4.0 — public and private rooms
const roomsOldApi = api;
const roomsOldSnapshot = G.snapshot;

G.snapshot = function(game, id) {
    return {
        ...roomsOldSnapshot(game, id),
        visibility: rooms.get(game.code)?.visibility || 'private'
    };
};

api = function(req, res, url, body) {
    if (url === '/api/create') {
        if (rooms.size >= MAX_ROOMS)
            return err(res, 'Server room limit reached.', 503);

        let code = codeGen();
        while (rooms.has(code)) code = codeGen();

        const r = {
            game: G.create(code),
            sessions: new Map(),
            touched: Date.now(),
            visibility: body.visibility === 'public' ? 'public' : 'private'
        };

        rooms.set(code, r);
        return send(res, 200, enter(r, body.name));
    }

    if (url === '/api/rooms') {
        const list = [];

        for (const r of rooms.values()) {
            const g = r.game;

            if (r.visibility !== 'public' ||
                g.phase !== 'lobby' ||
                g.players.length >= G.MAX) continue;

            list.push({
                code: g.code,
                host: g.players.find(p => p.id === g.host)?.name || 'Unknown',
                players: g.players.length,
                max: G.MAX
            });
        }

        return send(res, 200, { rooms: list });
    }

    if (url === '/api/visibility') {
        const r = rooms.get(roomCode(body.code));

        if (!r) return err(res, 'Room not found', 404);

        const s = r.sessions.get(body.token);

        if (!s || s.id !== r.game.host)
            return err(res, 'Only the host can do this.', 403);

        if (r.game.phase !== 'lobby')
            return err(res, 'Change visibility before starting.');

        if (!['public', 'private'].includes(body.visibility))
            return err(res, 'Invalid visibility.');

        r.visibility = body.visibility;
        s.last = Date.now();

        return send(res, 200, { visibility: r.visibility });
    }

    if (url === '/api/join' && body.publicOnly === true) {
        const r = rooms.get(roomCode(body.code));

        if (r?.visibility !== 'public')
            return err(res, 'This room is no longer public.', 404);
    }

    return roomsOldApi(req, res, url, body);
};

// CRUCIFIX v0.5.0 — persistent accounts and cosmetic shop
const shopItems = {
    crimson: { name: 'Crimson Hood', kind: 'avatar', cost: 50, color: '#b95260' },
    frost: { name: 'Frost Hood', kind: 'avatar', cost: 75, color: '#83c9e7' },
    royal: { name: 'Royal Hood', kind: 'avatar', cost: 125, color: '#a68ade' },
    ember: { name: 'Ember Scythe', kind: 'scythe', cost: 80, color: '#ff9261' },
    spectral: { name: 'Spectral Scythe', kind: 'scythe', cost: 150, color: '#7de9bf' },
    obsidian: { name: 'Obsidian Scythe', kind: 'scythe', cost: 250, color: '#b08cf1' }
};

const accountDbUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const accountDbKey = process.env.SUPABASE_KEY || '';
const accountFields = 'username,rubies,owned,avatar,scythe';
const accountTokens = new Map(), accountLimits = new Map();

let accountHashes = 0;

function accountFail(message, status = 400) {
    throw Object.assign(new Error(message), { status });
}

async function accountDb(path, method = 'GET', body) {
    if (!accountDbUrl || !accountDbKey)
        accountFail('Accounts are not configured on this server.', 503);

    const headers = {
        apikey: accountDbKey,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
    };

    if (accountDbKey.startsWith('eyJ'))
        headers.Authorization = 'Bearer ' + accountDbKey;

    const response = await fetch(accountDbUrl + '/rest/v1/' + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
        redirect: 'error'
    });

    const data = await response.json();

    if (!response.ok) {
        if (data.code === '23505')
            accountFail('Username already exists.', 409);

        if (['Not enough rubies', 'Item not owned'].includes(data.message))
            accountFail(data.message);

        accountFail('Account database unavailable. Try again.', 503);
    }

    return data;
}

function accountProfile(a) {
    return {
        username: a.username,
        rubies: a.rubies,
        owned: a.owned,
        avatar: a.avatar,
        scythe: a.scythe
    };
}

async function accountRead(u, password = false) {
    const rows = await accountDb(
        'crucifix_accounts?username=eq.' +
        encodeURIComponent(u) +
        '&select=' + accountFields +
        (password ? ',password_hash' : '')
    );

    return rows[0];
}

function accountLimit(key, max) {
    const now = Date.now();
    const entry = accountLimits.get(key);

    if (!entry || entry.until <= now) {
        if (accountLimits.size >= 10000)
            accountFail('Server busy. Try again later.', 429);

        accountLimits.set(key, {
            count: 1,
            until: now + 60000
        });
    } else if (++entry.count > max) {
        accountFail('Too many attempts. Try again in a minute.', 429);
    }
}

async function accountHash(password, salt) {
    if (accountHashes >= 2)
        accountFail('Login server busy. Try again shortly.', 429);

    accountHashes++;

    try {
        return await new Promise((resolve, reject) => {
            crypto.scrypt(password, salt, 32, {
                N: 32768,
                r: 8,
                p: 3,
                maxmem: 64 * 1024 * 1024
            }, (e, hash) => e ? reject(e) : resolve(hash));
        });
    } finally {
        accountHashes--;
    }
}

function accountSession(value) {
    if (typeof value !== 'string')
        accountFail('Sign in first.', 401);

    const s = accountTokens.get(value);

    if (!s || s.until <= Date.now()) {
        accountTokens.delete(value);
        accountFail('Session expired. Sign in again.', 401);
    }

    return s;
}

setInterval(() => {
    const now = Date.now();

    for (const [k,v] of accountTokens)
        if (v.until <= now) accountTokens.delete(k);

    for (const [k,v] of accountLimits)
        if (v.until <= now) accountLimits.delete(k);

}, 60000).unref();

async function accountRoute(req, res, url, body) {
    const action = url.slice('/api/account/'.length);

    if (action === 'register' || action === 'login') {
        const u = typeof body.username === 'string'
            ? body.username.toLowerCase().trim() : '';

        const password = body.password;

        if (!/^[a-z0-9_]{3,18}$/.test(u) ||
            typeof password !== 'string' ||
            password.length < 12 ||
            password.length > 128)
            accountFail(
                'Username: 3–18 letters, numbers or _. Password: 12–128 characters.'
            );

        const ip = String(req.socket.remoteAddress || 'unknown');

        accountLimit('auth-ip:' + ip, 30);
        accountLimit('auth-user:' + u, 6);

        if (accountTokens.size >= 2000)
            accountFail('Server busy. Try again later.', 503);

        let a;

        if (action === 'register') {
            const salt = crypto.randomBytes(16).toString('hex');
            const hash = await accountHash(password, salt);

            const rows = await accountDb('crucifix_accounts', 'POST', {
                username: u,
                password_hash: salt + ':' + hash.toString('hex')
            });

            a = rows[0];
        } else {
            a = await accountRead(u, true);

            const [salt, stored] = (
                a?.password_hash ||
                '0'.repeat(32) + ':' + '0'.repeat(64)
            ).split(':');

            const calculated = await accountHash(password, salt);
            const expected = Buffer.from(stored, 'hex');

            if (!a ||
                expected.length !== calculated.length ||
                !crypto.timingSafeEqual(expected, calculated))
                accountFail('Incorrect username or password.', 401);
        }

        const auth = rand();

        accountTokens.set(auth, {
            username: a.username,
            until: Date.now() + 12 * 3600000
        });

        return send(res, 200, {
            auth,
            profile: accountProfile(a),
            items: shopItems
        });
    }

    const s = accountSession(body.auth);

    if (action === 'logout') {
        accountTokens.delete(body.auth);
        return send(res, 200, { ok: true });
    }

    accountLimit('account:' + s.username, 60);

    if (action === 'me') {
        const a = await accountRead(s.username);

        if (!a) accountFail('Account not found.', 401);

        return send(res, 200, {
            profile: accountProfile(a),
            items: shopItems
        });
    }

    if (action === 'buy' || action === 'equip') {
        const item = body.item;

        const entry =
            typeof item === 'string' &&
            Object.hasOwn(shopItems, item)
                ? shopItems[item]
                : null;

        const kind = item === 'default'
            ? body.kind
            : entry?.kind;

        if (!['avatar','scythe'].includes(kind) ||
            (!entry && (item !== 'default' || action !== 'equip')))
            accountFail('Invalid item.');

        const a = await accountDb('rpc/crucifix_shop', 'POST', {
            u: s.username,
            item,
            kind,
            cost: entry?.cost || 0,
            operation: action
        });

        return send(res, 200, {
            profile: accountProfile(a),
            items: shopItems
        });
    }

    accountFail('Not found.', 404);
}

// Attach verified accounts to existing multiplayer sessions.
const accountsOldEnter = enter;
const accountsOldApi = api;

let accountsEntering = null;

enter = function(r, n) {
    const a = accountsEntering;

    const result = accountsOldEnter(
        r,
        a ? a.username : n
    );

    if (a) {
        const session = r.sessions.get(result.token);

        session.account = a.username;

        session.cosmetics = {
            avatar: a.avatar,
            scythe: a.scythe
        };

        result.state = G.snapshot(r.game, result.id);
    }

    return result;
};

api = function(req, res, url, body) {
    if (!url.startsWith('/api/account/') &&
        !(['/api/create','/api/join'].includes(url) && body.accountAuth))
        return accountsOldApi(req, res, url, body);

    (async () => {
        if (url.startsWith('/api/account/'))
            return accountRoute(req, res, url, body);

        const s = accountSession(body.accountAuth);

        accountLimit('join:' + s.username, 20);

        const a = await accountRead(s.username);

        if (!a) accountFail('Account not found.', 401);

        for (const r of rooms.values()) {
            for (const session of r.sessions.values()) {
                if (session.account === a.username)
                    accountFail(
                        'This account is already in a room. Leave it first.'
                    );
            }
        }

        accountsEntering = a;

        try {
            return accountsOldApi(req, res, url, body);
        } finally {
            accountsEntering = null;
        }

    })().catch(e => err(
        res,
        e.status ? e.message : 'Account service unavailable.',
        e.status || 503
    ));
};

// Online match rewards.
const accountsOldStart = G.start;
const accountsOldTick = G.tick;
const accountsOldSnapshot = G.snapshot;

G.start = function(g, forced) {
    const ok = accountsOldStart(g, forced);

    if (ok) {
        const r = rooms.get(g.code);

        const members = [...(r?.sessions.values() || [])]
            .filter(s => s.account);

        g.accountRound = {
            id: crypto.randomUUID(),
            count: new Set(members.map(s => s.account)).size,
            rewards: new Map()
        };
    }

    return ok;
};

async function accountAward(round, session, amount, attempt = 0) {
    const reward = round.rewards.get(session.id);

    try {
        reward.balance = await accountDb(
            'rpc/crucifix_reward',
            'POST',
            {
                u: session.account,
                rid: round.id,
                amount
            }
        );

        reward.status = 'paid';

    } catch {
        if (attempt < 5) {
            setTimeout(() => {
                accountAward(round, session, amount, attempt + 1);
            }, 5000).unref();
        } else {
            reward.status = 'failed';
        }
    }
}

G.tick = function(g, dt) {
    const before = g.phase;

    accountsOldTick(g, dt);

    if (before !== 'playing' || g.phase !== 'ended')
        return;

    const round = g.accountRound;
    const r = rooms.get(g.code);

    if (!r ||
        !round ||
        round.count < 2 ||
        G.DURATION - g.remaining < 60)
        return;

    for (const s of r.sessions.values()) {
        if (!s.account) continue;

        const p = g.players.find(
            p => p.id === s.id && !p.bot
        );

        if (!p) continue;

        const won = p.killer === (g.winner === 'killer');
        const amount = won ? 20 : 10;

        round.rewards.set(s.id, {
            amount,
            status: 'pending'
        });

        accountAward(round, s, amount);
    }
};

G.snapshot = function(g, id) {
    const snap = accountsOldSnapshot(g, id);
    const r = rooms.get(g.code);

    if (r) {
        for (const s of r.sessions.values()) {
            const p = snap.players.find(
                p => p.id === s.id
            );

            if (!p || !s.account) continue;

            p.account = true;
            p.avatar = s.cosmetics.avatar;

            if (g.revealed && p.killer)
                p.scythe = s.cosmetics.scythe;
        }
    }

    if (g.phase === 'ended')
        snap.rubyReward = g.accountRound?.rewards.get(id) || null;

    return snap;
};
