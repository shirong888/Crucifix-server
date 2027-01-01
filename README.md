# CRUCIFIX — YC Studio
Version 0.1.0 · playable prototype

An original, top-down asymmetric multiplayer survival horror game.

## Rules
- 12-minute rounds, 2–10 players. One randomly selected killer; all other players are survivors.
- The killer initially appears identical to everyone else, with no visible weapon. The first elimination reveals the killer and permanently displays the scythe.
- The scythe has a 1.35-second attack recovery. After being revealed, the killer can dash forward (6-second cooldown).
- The survivors win by surviving until the timer expires or collecting three randomly placed, shared key fragments, unlocking the crucifix in the sanctuary, and using it near the revealed killer.
- The crucifix drops if its holder is eliminated. The killer wins by eliminating all survivors.
- Eliminated players spectate. No respawning.

## Controls
WASD / arrow keys: move
Shift: sprint (stamina)
Mouse: aim
Left click / Space: attack or use the crucifix
E: collect a fragment / pick up the crucifix
Q: killer dash (after reveal)
Tab: change spectator target

## Play offline
Open public/index.html in a desktop browser, select **Play with bots**, choose a role or Random, and start. No installation, account, internet connection or server is needed for practice. The separately supplied standalone HTML contains the same frontend in one file.

## Play online on your own computer
1. Install Node.js 18 or newer.
2. Open a terminal in the folder containing server.js and package.json.
3. Run `npm start` (or `node server.js`). No npm install is required.
4. Open http://localhost:8080 in a browser. Select Online multiplayer, leave the server URL blank, and create a room.
5. For a test with two browser windows on the same computer, open the same URL in a second window, enter the room code and join.
6. For another device on the same trusted local network, open the host computer's LAN address using port 8080. Local firewall rules must permit the connection. Do not expose a development machine to the internet directly.
7. The host can start the match with at least two players, or enable bots to fill up to six seats.

## GitHub Pages + a multiplayer host
GitHub Pages hosts the static game interface but cannot run the Node game server.
- Upload the four files in public/ to the publishing directory of a GitHub Pages repository (index.html, style.css, engine.js, client.js).
- Enable Pages for that publishing location.
- Separately deploy this whole project to a Node.js host. Use `npm start` as its start command. The service listens on the PORT environment variable (8080 by default).
- Enter the public backend's HTTPS URL in the multiplayer menu on the GitHub Pages site. The same URL must be used by every player.
- For production hosting, set FRONTEND_ORIGIN to your GitHub Pages origin (for example https://yourname.github.io), use HTTPS, and add suitable rate limiting and monitoring.
- The Node server also serves the static frontend itself, so you can test both together without GitHub Pages.

The server is authoritative for movement, collision, role assignment, the clock, attacks, key pickups and win conditions. This prototype uses HTTP snapshot polling (~10 times per second), not WebSockets. The backend currently keeps rooms in memory, and resetting/restarting the server ends active matches. Internet-scale matchmaking, persistent accounts, anti-cheat hardening, mobile controls, sound, and additional maps are future work. Online play across the public internet requires your own running server; no server or GitHub Pages deployment is included.

## Tests
Run `npm test` to check the engine's secret roles, reveal, dash, key collection, crucifix victory, timer victory, killer victory and bot simulation. A local two-session HTTP integration check also passed when preparing this prototype.
