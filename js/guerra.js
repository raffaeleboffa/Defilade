import * as THREE from 'three';
import { heightAt, hasLOS, trenchDist, cellOf, cellCenter } from './world.js';
import { MAP_SIZE, BASES, SOLDIER } from './config.js';

const up = s => !s.userData.dead && !s.userData.downed;
const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true });
const BOX = new THREE.BoxGeometry(1, 1, 1);

export function createWar(game) {
    let shots = [], t = 0, scan = 0, shout = 0;
    const scene = game.scene;

    // ---- memoria del pericolo ----
    const tracer = game.effects.tracer;
    game.effects.tracer = (a, b, c) => {
        shots.push({ a: a.clone(), b: b.clone(), t, red: c !== 0xffd27a });
        tracer(a, b, c);
    };
    game.underFire = (x, z) => shots.some(s => s.red && t - s.t < 8 && Math.hypot(s.b.x - x, s.b.z - z) < 14);

    function findCover(s, from) {
        const sx = cellOf(s.position.x), sz = cellOf(s.position.z);
        for (let r = 0; r <= 12; r++)
            for (let i = -r; i <= r; i++)
                for (let j = -r; j <= r; j++) {
                    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
                    const cx = sx + i, cz = sz + j;
                    if (!game.nav.walkCell(cx, cz) || game.world.blocked[cx * MAP_SIZE + cz]) continue;
                    const x = cellCenter(cx), z = cellCenter(cz);
                    if (game.soldiers.some(o => o !== s && up(o) && o.userData.spot && d2(o.userData.spot, { x, z }) < 1.5)) continue;
                    if ((trenchDist(x, z) >= 1.1 && trenchDist(x, z) <= 2.2) || !hasLOS(game.world, from.x, from.z, 1.45, x, z, 0.9))
                        return new THREE.Vector3(x, 0, z);
                }
        return null;
    }

    function think(s, dt) {
        const d = s.userData, p = s.position;
        const mates = game.soldiers.filter(o => o !== s && o.userData.team === d.team && d2(o.position, p) < 12);
        const hit = shots.findLast(h => h.red === (d.team === 'blue') && t - h.t < 2 && d2(h.b, p) < 6);
        let fear = Math.max(0, (d.fear || 0) - dt * 0.12);
        if (d.suppressed > 0 || hit) fear += dt * 0.9;
        if (mates.some(o => o.userData.downed && d2(o.position, p) < 6)) fear += dt * 0.2;
        if (mates.some(o => up(o) && o.userData.fear > 0.6 && d2(o.position, p) < 10)) fear += dt * 0.1;
        if (mates.some(o => up(o) && o.userData.role === 'ufficiale')) fear -= dt * 0.15; // l'ufficiale rincuora
        d.fear = THREE.MathUtils.clamp(fear, 0, 1);
        if (d.possessed || d.carry) return;

        const danger = d.fear > 0.15 || d.suppressed > 0;
        const far = d.path?.length && d2(d.path.at(-1), p) > 25;
        d.running = !!(d.moving && (danger || far || d.sprint));
        d.speed = d.running ? 4.8 : d.enemy ? 2.9 : 2.4;
        d.sprint = false;
        if (d.busy) return;

        if (d.fear > 0.7) d.suppressed = Math.max(d.suppressed, 0.3); // stress: mira peggiore
        const threat = d.enemy?.position || hit?.a || d.threat;
        if (hit) d.threat = hit.a;
        const calm = !danger && !d.enemy;
        d.crouching = false;
        if (calm) {
            d.spot = null;
            if (trenchDist(p.x, p.z) < 2.4) d.health = Math.min(100, d.health + dt);
            const full = { mitragliere: 150, cecchino: 10 }[d.role] ?? 30;
            if (d.ammo !== undefined && d.ammo < full / 2) { d.ammo = full; d.fireCd = 2; }
            return;
        }
        if (threat && !d.moving) s.rotation.y = Math.atan2(threat.x - p.x, threat.z - p.z);
        const close = mates.find(o => up(o) && d2(o.position, p) < 1.5);
        if (close) { d.kx = (p.x - close.position.x) * 1.5; d.kz = (p.z - close.position.z) * 1.5; }

        // ripiega verso i compagni se isolato
        if (d.enemy && d.team === 'blue' && !d.manual && !mates.some(up)) {
            const friend = game.soldiers.find(o => o !== s && up(o) && o.userData.team === d.team && d2(o.position, p) < 40);
            if (friend) d.danger = { until: game.time + 1, to: friend.position.clone() };
        }
        if (d.role === 'mitragliere' && !d.enemy && threat && Math.random() < dt * 2 && d2(threat, p) < 25) {
            game.effects.tracer(p.clone().setY(1.2), threat.clone().setY(1), d.team === 'blue' ? 0xffd27a : 0xff6a4a);
            for (const o of game.soldiers) if (o.userData.team !== d.team && d2(o.position, threat) < 3) o.userData.suppressed = 1.5;
        }
        if (d.manual || !threat || d.guard || (d.assault > game.time && d.fear < 0.8)) return;

        d.lastSeen = game.time;
        if (d.order?.auto) { d.order = null; d.path = null; }
        if (!d.spot && !(d.seekAt > t)) { d.seekAt = t + 1.5; d.spot = game.bestCover(s, threat); }
        if (d.spot && d2(d.spot, p) > 1) d.danger = { until: game.time + 0.5, to: d.spot };
        else if (d.spot) { d.inCover = true; d.coverPoint = d.spot; d.danger = null; }
        else d.crouching = true; // nessun riparo: si abbassa
        if (d.team === 'blue' && t > shout) { shout = t + 12; game.log('«Sotto il fuoco! Al riparo!»', 'warn'); }
    }

    // ---- nebbia di guerra ----
    const log = game.log;
    game.log = (text, kind) => { if (!/^(Nemico|Carro nemico)/.test(text)) log(text, kind); };
    function reveal() {
        const blues = game.soldiers.filter(s => s.userData.team === 'blue' && up(s));
        for (const e of [...game.soldiers, ...(game.vehicles || [])]) {
            if (e.userData.team !== 'red') continue;
            const p = e.position;
            const seen = blues.some(b => d2(b.position, p) < 65 && hasLOS(game.world, b.position.x, b.position.z, 1.6, p.x, p.z, 1.4))
                || shots.some(h => h.red && t - h.t < 1.5 && d2(h.a, p) < 2);
            if (seen) { e.userData.seenT = t; e.userData.ghost = p.clone(); }
            const show = t - (e.userData.seenT ?? -99) < 3;
            e.traverse(o => o.layers.set(show ? 0 : 1));
        }
    }
    const hud = game.hud, draw = hud.draw, update = hud.update;
    hud.draw = () => {
        const all = game.soldiers, tanks = game.vehicles;
        const known = e => e.userData.team === 'blue' || t - (e.userData.seenT ?? -99) < 12;
        game.soldiers = all.filter(known).map(e => e.userData.team === 'blue' ? e : {
            position: e.userData.ghost,
            userData: { team: 'red', dead: e.userData.dead, health: SOLDIER.maxHealth },
        });
        game.vehicles = tanks.filter(known).map(v => v.userData.team === 'blue' ? v : { position: v.userData.ghost, userData: v.userData });
        draw();
        game.soldiers = all; game.vehicles = tanks;
    };
    const status = document.createElement('div');
    status.className = 'panel';
    status.style.cssText = 'top:200px;right:20px;font-size:11px';
    document.getElementById('ui').append(status);
    hud.update = match => {
        update(match);
        document.getElementById('units').textContent = `${match.state.counts.blue} / ?`;
        const b = game.soldiers.filter(s => s.userData.team === 'blue' && up(s));
        const f = b.reduce((n, s) => n + (s.userData.fear || 0), 0) / (b.length || 1);
        status.textContent = `Morale ${Math.round(100 - f * 100)}% · ${b.filter(s => s.userData.fear > 0.3).length} sotto pressione`;
    };

    // ---- grafica della mappa ----
    const o = new THREE.Object3D();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function scatter(geo, color, n, sx, sy, sz, lift, near) {
        const im = new THREE.InstancedMesh(geo, mat(color), n);
        for (let i = 0; i < n; i++) {
            let x = rnd() * 300 - 150, z = rnd() * 300 - 150;
            for (let k = 0; near && k < 60 && Math.abs(trenchDist(x, z) - 4) > 1; k++) { x = rnd() * 240 - 120; z = rnd() * 240 - 120; }
            const k = 0.6 + rnd() * 0.8;
            o.position.set(x, heightAt(x, z) + lift, z); o.rotation.set(0, rnd() * 6, 0);
            o.scale.set(sx * k, sy * k, sz * k); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
        }
        scene.add(im);
    }
    const ball = new THREE.IcosahedronGeometry(1, 0), cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
    scatter(ball, 0x41592f, 700, 0.6, 0.45, 0.6, 0.25);          // cespugli
    scatter(cyl, 0xa39a55, 1500, 0.03, 1, 0.03, 0.4);            // erba alta
    scatter(ball, 0xc4432f, 900, 0.09, 0.09, 0.09, 0.35);        // papaveri
    scatter(cyl, 0x5b442b, 160, 0.35, 0.5, 0.35, 0.2);           // ceppi
    scatter(BOX, 0x4d3824, 90, 3, 0.35, 0.35, 0.2);              // tronchi caduti
    scatter(BOX, 0x6b6b3d, 120, 0.8, 0.5, 0.5, 0.25, true);      // casse munizioni
    scatter(cyl, 0x4a5a52, 80, 0.35, 0.9, 0.35, 0.45, true);     // fusti
    scatter(cyl, 0x4f6470, 70, 1.4, 0.02, 1, 0.05);              // pozzanghere
    scatter(cyl, 0x2b251f, 120, 1.2, 0.02, 1.2, 0.07);           // terra bruciata
    const prop = (geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
        const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.scale.set(sx, sy, sz); scene.add(q); return q;
    };
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28; prop(ball, mat(0x6d7d78), Math.cos(a) * 285, 0, Math.sin(a) * 285, 45, 18 + i % 5 * 7, 45); }
    const clouds = Array.from({ length: 14 }, () => prop(ball, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 }), rnd() * 400 - 200, 75, rnd() * 400 - 200, 16, 3, 9));
    const flags = Object.entries(BASES).map(([team, b]) => {
        prop(cyl, mat(0x333333), b.x, 3.5, b.z, 0.08, 7, 0.08);
        return prop(BOX, mat(team === 'blue' ? 0x3d7fc4 : 0xc4483a), b.x + 1.1, 6.3, b.z, 2.2, 1.2, 0.06);
    });

    // ---- equipaggiamento ----
    const gear = [mat(0x3c4430), mat(0x6e5b3a), mat(0x1c1d1a)];
    function equip(s) {
        const r = s.userData.rig, id = s.userData.id;
        const add = (to, m, x, y, z, a, b, c) => {
            const q = new THREE.Mesh(BOX, gear[m]); q.position.set(x, y, z); q.scale.set(a, b, c);
            q.userData.owner = s; to.add(q); r.small.push(q);
        };
        add(r.upper, 0, 0.22, 0.05, -0.2, 0.13, 0.2, 0.09);      // borraccia
        add(r.upper, 1, 0, 0.6, -0.32, 0.46, 0.13, 0.13);        // coperta arrotolata
        add(r.upper, 2, -0.22, 0.22, -0.37, 0.05, 0.5, 0.04);    // vanghetta
        add(r.upper, 1, 0, 0.6, 0.12, 0.24, 0.08, 0.14);         // sciarpa
        add(r.upper, 2, 0.25, -0.02, 0.1, 0.07, 0.18, 0.1);      // fondina
        add(r.upper, 0, -0.25, 0.04, 0.12, 0.14, 0.2, 0.12);     // tascapane
        add(r.head, 2, 0, 0.11, 0.18, 0.22, 0.05, 0.03);         // occhialoni
        add(r.head, id % 2 ? 0 : 1, 0.09, 0.19, -0.03, 0.09, 0.05, 0.12); // frasche
        for (const k of r.knees) add(k, 1, 0, -0.34, 0, 0.17, 0.14, 0.17); // ghette
        if (id % 8 === 1) add(r.upper, 2, -0.14, 0.95, -0.3, 0.015, 0.8, 0.015); // antenna
    }

    return {
        step(dt) {
            t += dt;
            shots = shots.filter(h => t - h.t < 8);
            for (const s of game.soldiers) if (up(s)) think(s, dt);
        },
        view(dt) {
            if ((scan -= dt) <= 0) { scan = 0.3; reveal(); }
            for (const c of clouds) c.position.x = (c.position.x + dt * 2 + 200) % 400 - 200;
            for (const f of flags) f.rotation.y = Math.sin(performance.now() / 400) * 0.25;
            for (const s of game.soldiers) {
                const d = s.userData, r = d.rig, c = d.anim.clock, f = d.fear || 0;
                if (!d.geared) { d.geared = true; equip(s); }
                if (d.dead) continue;
                if (d.downed) { r.legs[0].rotation.x += Math.sin(performance.now() / 300 + d.id) * 0.35; continue; }
                r.upper.rotation.y = !d.moving && !d.enemy ? Math.sin(c * 0.3 + d.id) * 0.12 : 0; // peso
                r.head.rotation.x += f * 0.35;                                  // testa bassa
                r.head.rotation.y += Math.sin(c * 1.7) * f * 0.5;               // si guarda intorno
                r.upper.position.y -= f * 0.08;                                 // si rannicchia
                r.head.rotation.z = d.enemy && !d.moving ? -0.2 : 0;            // mira
                if (d.running) {
                    r.upper.rotation.x += 0.3;                                  // busto avanti
                    for (let i = 0; i < 2; i++) {
                        r.legs[i].rotation.x *= 1.35;                           // falcata
                        r.arms[i].rotation.x += Math.sin(c + i * 3.14) * 0.25;  // braccia
                    }
                } else if (d.moving) r.body.position.x += Math.sin(c) * 0.03;   // ondeggio
                if (d.health < 50 && d.moving) r.body.rotation.z += Math.abs(Math.sin(c)) * 0.1; // zoppia
                if (d.health < 40 && !d.enemy && !d.moving) r.arms[0].rotation.set(-0.3, 0, 0.6); // mano sul fianco
            }
        },
    };
}
