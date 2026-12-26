import { BASES } from './config.js';
import { addBox, heightAt } from './world.js';
import { createSoldier } from './soldier.js';
import { damage } from './combat.js';
import { place, createPreview } from './build.js';
import { createRescue } from './rescue.js';
import { createOfficers } from './officers.js';
import * as THREE from 'three';

const alive = s => !s.userData.dead && !s.userData.downed;
const TACTICS = ['automatica', 'assalto', 'aggiramento', 'difesa'];
const COST = { sacchi: 40, infermeria: 120, campo: 200 };

export function createTactics(game) {
    let id = 100, tactic = 0, supplies = 250, think = 0, wave = 150, mouse = null;
    const camps = [], medics = [], bombs = [], flashes = [];

    function spawn(team, x, z) {
        const s = createSoldier(game.scene, team, id++, x, z, team === 'blue' ? Math.PI / 2 : -Math.PI / 2);
        game.soldiers.push(s);
        return s;
    }
    for (let i = 0; i < 52; i++) spawn('blue', BASES.blue.x + 3 + (i % 4) * 2, (i - 26) * 0.9);
    // presidi nemici nelle trincee e alla base
    for (const [x, z] of [[-16, -30], [-16, 30], [31, -24], [31, 24], [66, -15], [66, 15], [78, 0], [90, 0], [102, -30], [102, 30], [126, 0], [165, 0], [20, -165], [20, 165]])
        for (let i = 0; i < 11; i++) {
            const p = game.nav.nearestWalkable(x, z + (i - 3) * 2);
            spawn('red', p.x, p.z).userData.home = p;
        }

    function go(s, x, z) {
        const dx = x - s.position.x, dz = z - s.position.z, len = Math.hypot(dx, dz);
        if (len < 3) return;
        const step = Math.min(1, 22 / len);
        const point = game.nav.nearestWalkable(s.position.x + dx * step, s.position.z + dz * step);
        if (point) s.userData.order = { type: 'move', point, auto: true };
    }

    const walls = [];
    function fortify(s) {
        const x = s.position.x + 4, z = s.position.z;
        if (s.userData.role !== 'geniere' || supplies < 120 || sites.length >= 2 || game.time < (game.autoBuildAt ?? 0)) return;
        const free = game.nav.nearestWalkable(x, z);
        if (!free || Math.hypot(free.x - x, free.z - z) > 0.8 || walls.some(w => Math.hypot(w.x - x, w.z - z) < 14)) return;
        supplies -= COST.sacchi;
        game.autoBuildAt = game.time + 30;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1, 4.6), new THREE.MeshStandardMaterial({ color: 0xa8946a, roughness: 1 }));
        mesh.position.set(x, heightAt(x, z) + 0.2, z);
        game.scene.add(mesh);
        walls.push({ x, z });
        sites.push({ kind: 'sacchi', x, z, turned: true, p: 0, crew: [], mesh });
        game.log('Il geniere decide di alzare un riparo.');
    }
    function autoPlan(s, lane) {
        const d = s.userData;
        const near = (team, r) => game.soldiers.filter(o => alive(o) && o.userData.team === team && o.position.distanceTo(s.position) < r).length;
        const foes = near('red', 55), friends = near('blue', 22);
        const tired = d.health < 90 || (!foes && game.time - (d.foughtAt ?? -99) < 30);
        if ((tired && !near('red', 35)) || (foes > friends && friends < 12)) {
            d.resting = true;
            d.health = Math.min(100, d.health + 3);
            fortify(s);
            return;
        }
        go(s, BASES.red.x, s.position.x < 130 ? lane * 2 : lane / 3);
    }
    function command() {
        for (const s of game.soldiers) {
            const d = s.userData;
            if (d.manual || TACTICS[tactic] !== 'difesa') d.guard = false;
            d.resting = false;
            if (!alive(s) || d.manual || d.busy) continue;
            if (d.order?.auto) {
                if (!d.mark || s.position.distanceTo(d.mark) > 1) { d.mark = s.position.clone(); d.markT = game.time; }
                else if (game.time - d.markT > 5) { Object.assign(d, { order: null, path: null, goal: null, fails: 0, rescueTarget: null }); d.markT = game.time; }
            }
            if (d.enemy) d.foughtAt = game.time;
            const hurtNear = game.soldiers.some(o => o !== s && o.userData.team === d.team && o.userData.downed
                && !o.userData.dead && !o.userData.ward && !o.userData.claimed && (!o.userData.rescuer || o.userData.rescuer === s) && o.position.distanceTo(s.position) < 20);
            if (d.enemy || game.time - d.lastSeen < 6 || hurtNear) { if (d.order?.auto && !d.order.officer) { d.order = null; d.path = null; } continue; }
            if (d.order || ((d.team === 'red' || TACTICS[tactic] === 'automatica') && d.plotone !== undefined)) continue;
            const lane = (d.id % 6 - 2.5) * 3;
            if (d.team === 'red') {
                if (d.home) go(s, d.home.x, d.home.z);
                else go(s, BASES.blue.x, lane / 3);
            } else if (TACTICS[tactic] === 'automatica') autoPlan(s, lane);
            else if (TACTICS[tactic] === 'difesa') {
                const z = -27 + (d.id * 7 % 37) * 1.5, x = d.id % 3 ? -62 : -100 + 5 * (z + 40) / 70;
                d.guard = Math.hypot(s.position.x - x, s.position.z - z) < 2.5;
                if (d.guard) s.rotation.y = Math.PI / 2;
                else s.userData.order = { type: 'move', point: game.nav.nearestWalkable(x, z), auto: true };
            }
            else if (TACTICS[tactic] === 'aggiramento' && s.position.x < 90) {
                go(s, Math.min(95, s.position.x + 25), (d.id % 2 ? 90 : -90) + lane);
            } else go(s, BASES.red.x, s.position.x < 130 ? lane * 2 : lane / 3);
        }
    }

    const sites = [];
    function release(u) { Object.assign(u.userData, { busy: false, hammer: false, kneel: false, path: null }); }
    function builders(dt) {
        for (let i = sites.length - 1; i >= 0; i--) {
            const c = sites[i];
            const dist = u => Math.hypot(u.position.x - c.x, u.position.z - c.z);
            const rank = u => dist(u) + (u.userData.role === 'geniere' ? 0 : 25);
            const danger = game.soldiers.some(o => alive(o) && o.userData.team === 'red' && Math.hypot(o.position.x - c.x, o.position.z - c.z) < 22) || !!game.underFire?.(c.x, c.z);
            c.crew = c.crew.filter(u => {
                const ok = alive(u) && !u.userData.order && !danger;
                if (!ok) release(u);
                return ok;
            });
            while (!danger && c.crew.length < 3) {
                const u = game.soldiers.filter(u => alive(u) && u.userData.team === 'blue' && !u.userData.busy && !u.userData.possessed
                    && u.userData.role !== 'ufficiale' && (u.userData.role === 'geniere' || dist(u) < 30)).sort((a, b) => rank(a) - rank(b))[0];
                if (!u) break;
                Object.assign(u.userData, { busy: true, order: null, path: null, guard: false, inCover: false });
                c.crew.push(u);
            }
            c.crew.forEach((u, n) => {
                const d = u.userData, near = dist(u) < 5.5;
                d.hammer = d.kneel = near;
                if (near) { d.path = null; u.rotation.y = Math.atan2(c.x - u.position.x, c.z - u.position.z); c.p += dt / 14; }
                else if (!d.path) d.path = game.nav.findPath(u.position, { x: c.x + Math.cos(n * 2.1) * 3.5, z: c.z + Math.sin(n * 2.1) * 3.5 });
            });
            c.mesh.scale.y = 0.15 + c.p;
            if (c.p < 1) continue;
            c.crew.forEach(release);
            game.scene.remove(c.mesh);
            const old = turned; turned = c.turned; add(c.kind, c.x, c.z); turned = old;
            sites.splice(i, 1);
            game.log('Costruzione completata.', 'good');
        }
    }
    const preview = createPreview(game);
    let kind = null, turned = true;
    const valid = p => !!p && supplies >= COST[kind] && game.soldiers.some(s => alive(s) && s.userData.team === 'blue' && Math.hypot(s.position.x - p.x, s.position.z - p.z) < 18);
    const build = k => { kind = k; };
    function add(k, x, z) {
        place(game, k, x, z, turned);
        if (k === 'campo') camps.push({ x, z, t: 30 });
        if (k === 'infermeria') medics.push({ x, z });
    }
    add('infermeria', BASES.blue.x + 2, 16);
    const rescue = createRescue(game, medics);
    const officers = createOfficers(game, () => TACTICS[tactic]);
    addEventListener('pointerdown', e => {
        if (!kind || e.target !== game.canvas || e.button !== 0) return;
        e.stopPropagation();
        if (!valid(mouse)) return game.log('Qui non puoi: servono rifornimenti e soldati vicini.', 'warn');
        supplies -= COST[kind];
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(turned ? 1.2 : 4.6, 1, turned ? 4.6 : 1.2), new THREE.MeshStandardMaterial({ color: 0xa8946a, roughness: 1 }));
        mesh.position.set(mouse.x, heightAt(mouse.x, mouse.z) + 0.3, mouse.z);
        game.scene.add(mesh);
        sites.push({ kind, x: mouse.x, z: mouse.z, turned, p: 0, crew: [], mesh });
        game.log('Cantiere aperto: arrivano i genieri.');
    }, true);
    addEventListener('pointerup', e => {
        if (kind && e.button === 2) { e.stopPropagation(); kind = null; }
    }, true);

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.style.cssText = 'top:80px;left:240px;pointer-events:auto;font-size:11px';
    const info = document.createElement('div');
    panel.append(info);
    const actions = {
        t: ['Cambia tattica (T)', () => { tactic = (tactic + 1) % 4; for (const s of game.soldiers) if (s.userData.order?.auto && s.userData.team === 'blue') s.userData.order = null; }],
        r: ['Torna automatici (R)', () => { for (const s of game.selection) Object.assign(s.userData, { manual: false, order: null, path: null }); }],
        v: ['Sacchi 40 (V)', () => build('sacchi')],
        f: ['Infermeria 120 (F)', () => build('infermeria')],
        c: ['Campo 200 (C)', () => build('campo')],
    };
    actions.z = ['Ruota (Z)', () => { turned = !turned; }];
    actions.escape = ['Annulla (Esc)', () => { kind = null; }];
    for (const [key, [text, run]] of Object.entries(actions)) {
        const b = document.createElement('button');
        b.textContent = text;
        b.style.margin = '4px 4px 0 0';
        b.onclick = () => { run(); b.blur(); };
        panel.append(b);
    }
    document.getElementById('ui').append(panel);

    addEventListener('pointermove', e => {
        if (e.target !== game.canvas) return;
        game.ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, game.camera);
        mouse = game.ray.intersectObject(game.ground)[0]?.point ?? null;
    });
    addEventListener('keydown', e => {
        const k = e.key.toLowerCase();
        if (e.repeat) return;
        if (k === 'x') for (const s of game.selection) Object.assign(s.userData, { manual: true, freeAt: Infinity });
        actions[k]?.[1]();
    });

    return function update(dt) {
        game.tactic = TACTICS[tactic];
        for (const s of game.soldiers) {
            const d = s.userData;
            if (d.order && !d.order.auto) { d.manual = true; d.freeAt = game.time + 15; }
            else if (d.manual && !d.order && game.time > d.freeAt) d.manual = false;
        }
        supplies += dt * 3;
        if ((think -= dt) <= 0) { think = 1; command(); }
        if ((wave -= dt) <= 0) {
            wave = 120;
            for (let i = 0; i < 16; i++) spawn('red', BASES.red.x - 4, (i - 6) * 1.6);
            game.log('Contrattacco nemico in arrivo!', 'bad');
        }
        for (const c of camps) if ((c.t -= dt) <= 0) {
            c.t = 30;
            const p = game.nav.nearestWalkable(c.x + 3, c.z);
            if (p && game.soldiers.filter(s => alive(s) && s.userData.team === 'blue').length < 75) spawn('blue', p.x, p.z);
        }
        for (const s of game.soldiers) {
            const d = s.userData;
            if (!alive(s)) continue;
            if (d.team === 'blue' && medics.some(m => Math.hypot(s.position.x - m.x, s.position.z - m.z) < 10))
                d.health = Math.min(100, d.health + dt * 6);
            d.bombCd = (d.bombCd ?? 8) - dt;
            const e = d.enemy;
            if (d.bombCd <= 0 && (d.nades ?? 2) > 0 && e && alive(e) && !d.moving && game.time > (game.nadeAt?.[d.team] ?? 0)
                && s.position.distanceTo(e.position) > 7 && s.position.distanceTo(e.position) < 17
                && (e.userData.inCover || game.soldiers.filter(o => alive(o) && o.userData.team === e.userData.team && o.position.distanceTo(e.position) < 4).length >= 3)
                && !game.soldiers.some(o => o.userData.team === d.team && !o.userData.dead && o.position.distanceTo(e.position) < 6)) {
                d.bombCd = 30;
                d.nades = (d.nades ?? 2) - 1;
                (game.nadeAt ??= {})[d.team] = game.time + 8;
                const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: 0x151510 }));
                const ring = new THREE.Object3D();
                const p = e.position.clone().setY(0);
                ring.position.set(p.x, heightAt(p.x, p.z) + 0.3, p.z);
                game.scene.add(m, ring);
                d.throwT = 0.6;
                if (d.team === 'red') game.log('Granata! Via di lì!', 'warn');
                for (const o of game.soldiers) {
                    const away = o.position.clone().sub(p).setY(0);
                    if (away.length() > 6 || o === s) continue;
                    o.userData.danger = { until: game.time + 1.6, to: o.position.clone().add(away.setLength(7)) };
                    o.userData.repathCd = 0;
                }
                bombs.push({ p, o: s.position.clone().setY(0), t: 1.4, from: s, m, ring });
            }
        }
        for (let i = bombs.length - 1; i >= 0; i--) {
            const b = bombs[i];
            b.t -= dt;
            const k = Math.min(1, 1 - b.t / 1.4);
            b.m.position.lerpVectors(b.o, b.p, k);
            b.m.position.y = heightAt(b.m.position.x, b.m.position.z) + 1.5 * (1 - k) + Math.sin(k * Math.PI) * 6;
            if (b.t > 0) continue;
            game.scene.remove(b.m, b.ring);
            const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true }));
            flash.position.set(b.p.x, heightAt(b.p.x, b.p.z) + 0.6, b.p.z);
            game.scene.add(flash);
            flashes.push(flash);
            game.effects.puff(b.p.clone().setY(heightAt(b.p.x, b.p.z)), 0x756a55, 24, 1.2, 3);
            for (const s of game.soldiers)
                if (s.userData.team !== b.from.userData.team && s.position.distanceTo(b.p) < 4.5) damage(game, s, 150 * (1 - s.position.distanceTo(b.p) / 5), b.from);
            game.blast?.(b.p, b.from.userData.team);
            bombs.splice(i, 1);
        }
        for (let i = flashes.length - 1; i >= 0; i--) {
            const f = flashes[i];
            f.scale.addScalar(dt * 12);
            if ((f.material.opacity -= dt * 2.5) <= 0) { game.scene.remove(f); flashes.splice(i, 1); }
        }
        rescue(dt);
        builders(dt);
        
        preview.show(kind, mouse, turned, kind && valid(mouse));
        info.textContent = `Rifornimenti: ${Math.floor(supplies)} | Tattica: ${TACTICS[tactic]}` + sites.map(c => ` | Cantiere ${Math.floor(c.p * 100)}% (${c.crew.length} uomini)`).join('');
    };
}
