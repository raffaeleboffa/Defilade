import * as THREE from 'three';
import { hasLOS, trenchDist, cellOf, cellCenter } from './world.js';
import { revive } from './combat.js';
import { MAP_SIZE } from './config.js';

const up = s => !s.userData.dead && !s.userData.downed;
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const BUSSOLA = ['sud', 'sud-est', 'est', 'nord-est', 'nord', 'nord-ovest', 'ovest', 'sud-ovest'];

export function createBrain(game) {
    const jobs = [];
    let shots = [], tick = 0, radio = 0;
    const tracer = game.effects.tracer;
    game.effects.tracer = (a, b, c) => { shots.push({ a: a.clone(), b: b.clone(), t: game.time }); tracer(a, b, c); };

    const sees = (a, p, h = 1.45) => hasLOS(game.world, a.x, a.z, h, p.x, p.z, 1.2);

    // cerca una cella valida: score restituisce null se va scartata
    function search(s, R, score) {
        const sx = cellOf(s.position.x), sz = cellOf(s.position.z);
        let best = null, top = -Infinity;
        for (let i = -R; i <= R; i += 2) for (let j = -R; j <= R; j += 2) {
            const cx = sx + i, cz = sz + j;
            if (!game.nav.walkCell(cx, cz) || game.world.blocked[cx * MAP_SIZE + cz]) continue;
            const p = new THREE.Vector3(cellCenter(cx), 0, cellCenter(cz));
            if (game.soldiers.some(o => o !== s && up(o) && d2(o.userData.spot || o.position, p) < 1.6)) continue;
            const v = score(p, Math.hypot(i, j));
            if (v !== null && v > top) { top = v; best = p; }
        }
        return best;
    }

    // riparo: nascosto da abbassato, capace di sparare da in piedi, meglio in trincea
    game.bestCover = (s, threat) => search(s, 14, (p, walk) => {
        const trench = trenchDist(p.x, p.z) < 0.9;
        const hidden = !sees(threat, p, 1.45) || !hasLOS(game.world, threat.x, threat.z, 1.45, p.x, p.z, 0.9);
        if (!hidden && !trench) return null;
        const near = d2(p, threat);
        if (near < 6) return null;
        return (trench ? 12 : 0) + (sees(p, threat) ? 10 : 0) - walk - Math.max(0, d2(s.position, threat) - near) * 0.5;
    });

    function order(s, point) {
        Object.assign(s.userData, { order: { type: 'move', point, auto: true, officer: true },
            path: null, goal: null, inCover: false, coverPoint: null, spot: null, assault: game.time + 6 });
    }

    function release(j) {
        const r = j.r.userData;
        Object.assign(r, { busy: false, kneel: false, sprint: false, path: null, order: null });
        for (const c of j.cover) { c.userData.covering = null; c.userData.order = null; c.userData.assault = 0; }
        if (j.p.userData.rescuer === j.r) j.p.userData.rescuer = null;
        j.p.userData.claimed = false;
        jobs.splice(jobs.indexOf(j), 1);
    }

    const free = s => { const d = s.userData; return up(s) && !d.busy && !d.possessed && !d.manual && !d.carry && !d.covering && !d.guard && !d.cura; };

    function planRescues() {
        const casualties = game.soldiers.filter(p => p.userData.downed && !p.userData.dead && !p.userData.claimed && !p.userData.ward && !p.userData.carried)
            .sort((a, b) => a.userData.downTimer - b.userData.downTimer);
        for (const p of casualties) {
            const team = p.userData.team;
            const foes = game.soldiers.filter(o => up(o) && o.userData.team !== team && d2(o.position, p.position) < 45);
            if (team === 'blue' && !foes.length) continue; // zona tranquilla: ci pensa la barella
            if (foes.some(o => d2(o.position, p.position) < 8)) continue;
            const mates = game.soldiers.filter(o => o.userData.team === team && free(o) && d2(o.position, p.position) < 30);
            const rank = o => d2(o.position, p.position) - (o.userData.role === 'medico' ? 12 : 0);
            const r = mates.filter(o => o.userData.health > 40).sort((a, b) => rank(a) - rank(b))[0];
            if (!r || d2(r.position, p.position) / 4 + 2 > p.userData.downTimer) continue;
            const cover = mates.filter(o => o !== r).sort((a, b) => rank(a) - rank(b)).slice(0, 2);
            if (foes.length && !cover.length) continue;
            Object.assign(r.userData, { busy: true, order: null, path: null, inCover: false, spot: null, rescueTarget: null });
            p.userData.claimed = true;
            p.userData.rescuer = r;
            const threat = foes[0]?.position.clone();
            for (const c of cover) {
                c.userData.covering = threat;
                if (threat) order(c, game.bestCover(c, threat) || c.position.clone());
            }
            jobs.push({ r, p, cover, threat, t: 0, age: 0, hp: r.userData.health });
            if (team === 'blue') game.log(`#${r.userData.id}: vado a prendere #${p.userData.id}, copritemi!`, 'warn');
        }
    }

    function runRescue(j, dt) {
        const r = j.r.userData, p = j.p.userData;
        j.age += dt;
        if (!up(j.r) || p.dead || !p.downed || j.age > 20 || r.health < j.hp - 30) return release(j);
        r.suppressed = Math.max(0, r.suppressed - dt);
        r.repathCd -= dt;
        r.sprint = true;
        if (d2(j.r.position, j.p.position) > 1.6) {
            if (!r.path && r.repathCd <= 0) { r.repathCd = 0.8; r.path = game.nav.findPath(j.r.position, j.p.position); }
            r.kneel = false;
        } else {
            r.path = null; r.kneel = true;
            j.t += dt * (r.role === 'medico' ? 2 : 1);
            if (j.t > 3) { revive(game, j.p); release(j); }
        }
    }

    function coverFire(s) {
        const d = s.userData, t = d.covering;
        if (!up(s) || !t || d.moving) return;
        d.assault = game.time + 1;
        d.order = { type: 'hold', auto: true };
        if (d.enemy || d.fireCd > 0 || !sees(s.position, t)) return;
        d.fireCd = d.role === 'mitragliere' ? 0.2 : 0.7;
        d.recoil = 1;
        const to = t.clone().add(new THREE.Vector3(Math.random() * 3 - 1.5, 1, Math.random() * 3 - 1.5));
        game.effects.tracer(s.position.clone().setY(1.3), to, d.team === 'blue' ? 0xffd27a : 0xff6a4a);
        for (const o of game.soldiers) if (o.userData.team !== d.team && d2(o.position, t) < 4) o.userData.suppressed = 1.5;
    }

    function think(s) {
        const d = s.userData, p = s.position;
        const heard = shots.findLast(h => d2(h.a, p) > 2 && (d2(h.a, p) < 60 || d2(h.b, p) < 8));
        if (heard) d.heard = { p: heard.a, t: game.time };
        if (d.enemy) {
            d.contact = { p: d.enemy.position.clone(), t: game.time };
            const fresh = !(d.said > game.time - 8);
            d.said = game.time;
            for (const o of game.soldiers) if (o !== s && up(o) && o.userData.team === d.team && d2(o.position, p) < 30 && !o.userData.enemy)
                o.userData.contact = { p: d.contact.p, t: game.time };
            if (fresh && d.team === 'blue' && game.time > radio) {
                radio = game.time + 7;
                const dx = d.enemy.position.x - p.x, dz = d.enemy.position.z - p.z;
                const dir = BUSSOLA[(Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) + 8) % 8];
                game.log(`#${d.id}: contatto a ${dir}, ${Math.round(Math.hypot(dx, dz))} metri!`);
            }
        }
        const known = d.contact && game.time - d.contact.t < 10 ? d.contact.p : d.heard && game.time - d.heard.t < 5 ? d.heard.p : null;
        d.focus = d.enemy?.position || known;
        if (!known || !free(s) || (d.order && !d.order.auto)) { d.blind = 0; return; }
        if (!d.moving && !d.enemy) s.rotation.y = Math.atan2(known.x - p.x, known.z - p.z);

        // antiblocco: fermo senza linea di tiro
        d.blind = d.moving || (sees(p, known) && d2(p, known) < 40) ? 0 : (d.blind || 0) + 0.3;
        if (d.blind < 2.4 || d.suppressed > 1 || d.health < 35) return;
        d.blind = 0;
        const side = d.id % 3 === 0 ? (d.id % 2 ? 1 : -1) : 0;
        const len = d2(p, known) || 1, nx = (known.z - p.z) / len * side, nz = -(known.x - p.x) / len * side;
        const spot = search(s, 18, (c, walk) => d2(c, known) < 38 && d2(c, known) > 8 && sees(c, known)
            ? (trenchDist(c.x, c.z) < 0.9 ? 8 : 0) + ((c.x - p.x) * nx + (c.z - p.z) * nz) - walk : null)
            || game.nav.nearestWalkable(p.x + (known.x - p.x) * 0.4 + nx * 10, p.z + (known.z - p.z) * 0.4 + nz * 10);
        if (spot) order(s, spot);
    }

    return {
        step(dt) {
            shots = shots.filter(h => game.time - h.t < 1.5);
            for (const j of [...jobs]) runRescue(j, dt);
            for (const s of game.soldiers) if (s.userData.covering) coverFire(s);
            if ((tick -= dt) > 0) return;
            tick = 0.3;
            planRescues();
            for (const s of game.soldiers) if (up(s)) think(s);
        },
        view(dt) {
            for (const s of game.soldiers) {
                const d = s.userData, head = d.rig.head;
                if (d.dead || d.downed || d.possessed) continue;
                const f = d.focus;
                let want = 0;
                if (f) want = wrap(Math.atan2(f.x - s.position.x, f.z - s.position.z) - s.rotation.y);
                else if (!d.moving) {
                    if (!(d.gazeT > game.time)) { d.gazeT = game.time + 2 + Math.random() * 3; d.gaze = (Math.floor(Math.random() * 3) - 1) * 0.6; }
                    want = d.gaze;
                }
                d.hy = (d.hy || 0) + (THREE.MathUtils.clamp(want, -1.2, 1.2) - (d.hy || 0)) * Math.min(1, dt * 5);
                head.rotation.y = d.hy;
                head.rotation.z = 0;
            }
        },
    };
}
