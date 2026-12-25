import { createNavigation } from './navigation.js';
import { trenchDist } from './world.js';
import * as THREE from 'three';
import { BASES } from './config.js';
import { heightAt } from './world.js';
import { damage } from './combat.js';

function makeTankNav(game) {
    const N = 400, src = game.world.blocked, blocked = new Uint8Array(N * N);
    for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
        const i = x * N + z;
        if (trenchDist(x - 199.5, z - 199.5) < 3.8) blocked[i] = 1;
        if (src[i]) for (const k of [i, i - 1, i + 1, i - N, i + N]) if (k >= 0 && k < N * N) blocked[k] = 1;
    }
    return createNavigation({ blocked });
}
export function createVehicles(game) {
    const list = game.vehicles = [];
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.25 });
    const box = (p, m, w, h, d, x, y, z) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o;
    };
    for (const team of ['blue', 'red']) for (const z of [-14, 14, 34]) {
        const g = new THREE.Group(), turret = new THREE.Group();
        const paint = mat(team === 'blue' ? 0x4f6340 : 0x7d5c42), dark = mat(0x252720);
        box(g, paint, 2.6, 0.8, 4.4, 0, 0.95, 0);
        for (const k of [-1, 1]) {
            box(g, dark, 0.6, 0.8, 4.8, k * 1.5, 0.5, 0);
            for (let i = -2; i <= 2; i++) {
                const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.66, 10), paint);
                w.rotation.z = Math.PI / 2; w.position.set(k * 1.52, 0.45, i * 0.95); g.add(w); box(w, dark, 0.5, 0.7, 0.1, 0, 0, 0); (g.wheels ??= []).push(w);
            }
        }
        box(turret, paint, 1.8, 0.7, 2, 0, 0, 0);
        g.barrel = box(turret, dark, 0.22, 0.22, 2.8, 0, 0.05, 2.2);
        box(g.barrel, dark, 0.36, 0.36, 0.35, 0, 0, 1.4);
        g.flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xffc050 }));
        g.flash.position.z = 2; g.flash.visible = false; g.barrel.add(g.flash);
        box(turret, dark, 0.04, 1.8, 0.04, -0.7, 1.2, -0.8);
        for (const k of [-1, 1]) box(g, paint, 0.75, 0.12, 5, k * 1.5, 0.98, 0);
        g.rotation.order = 'YXZ';
        box(turret, dark, 0.7, 0.18, 0.7, 0.35, 0.45, -0.3);
        turret.position.y = 1.7; g.add(turret);
        g.position.set(BASES[team].x + (team === 'blue' ? 9 : -9), 0, z);
        g.userData = { team, turret, hp: 400, cd: 4, at: 5, think: 0, path: null };
        game.scene.add(g); list.push(g);
    }
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const hurt = (v, n) => {
        const d = v.userData;
        if (d.hp <= 0) return;
        d.hp -= n;
        if (d.hp > 0) return;
        v.traverse(o => { if (o.isMesh) o.material = mat(0x1b1a17); });
        d.turret.rotation.z = 0.2;
        game.log(`Carro ${d.team === 'blue' ? 'alleato' : 'nemico'} distrutto!`, d.team === 'blue' ? 'bad' : 'good');
    };
    game.blast = (p, team) => list.forEach(v => { if (v.userData.team !== team && flat(v.position, p) < 4) hurt(v, 60); });

    return function update(dt) {
        for (const v of list) {
            const d = v.userData;
            v.position.y = heightAt(v.position.x, v.position.z);
            d.kick = Math.max(0, (d.kick || 0) - dt * 2.5);
            v.barrel.position.z = 2.2 - d.kick * 0.55;
            v.flash.visible = d.hp > 0 && d.kick > 0.75;
            v.rotation.x = -d.kick * 0.04 * Math.cos(d.turret.rotation.y);
            if (d.hp <= 0) {
                if (Math.random() < dt * 4) game.effects.puff(v.position.clone().setY(v.position.y + 2), 0x333333, 2, 1.8, 1);
                continue;
            }
            const foes = game.soldiers.filter(s => s.userData.team !== d.team && !s.userData.dead && !s.userData.downed);
            const target = [...list.filter(o => o.userData.team !== d.team && o.userData.hp > 0), ...foes]
                .find(o => flat(o.position, v.position) < 40);
            d.cd -= dt; d.at -= dt;
            // fanteria nemica vicina: razzo anticarro
            const rocket = d.at <= 0 && foes.find(s => s.userData.role === 'anticarro' && flat(s.position, v.position) < 30);
            if (rocket) {
                d.at = 7;
                game.effects.tracer(rocket.position.clone().setY(1.3), v.position.clone().setY(1.4), 0xffaa33);
                if (Math.random() < 0.7) hurt(v, 110);
            }
            if (target) {
                const a = Math.atan2(target.position.x - v.position.x, target.position.z - v.position.z) - v.rotation.y;
                const t = a - d.turret.rotation.y, diff = Math.atan2(Math.sin(t), Math.cos(t));
                d.turret.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.5);
                if (Math.abs(diff) < 0.1 && d.cd <= 0) {
                    d.cd = 6; d.kick = 1;
                    const p = target.position.clone().setY(0);
                    game.effects.tracer(v.position.clone().setY(1.8), p.clone().setY(1), 0xffe0a0);
                    game.effects.puff(p.clone().setY(heightAt(p.x, p.z)), 0x6d604a, 26, 1.3, 3);
                    if (target.userData.turret) hurt(target, 130);
                    else for (const s of foes) if (flat(s.position, p) < 3.5) damage(game, s, 90, null);
                }
                continue;
            }
            if ((d.think -= dt) <= 0) {
                d.think = 5;
                const goal = BASES[d.team === 'blue' ? 'red' : 'blue'];
                // i carri avanzano dopo 40 s
                d.path = game.time > 40 ? (game.tankNav ??= makeTankNav(game)).findPath(v.position, { x: goal.x, z: v.position.z * 0.6 }) : null;
            }
            const next = d.path?.[0];
            if (!next) continue;
            const dist = flat(next, v.position);
            if (dist < 1) { d.path.shift(); continue; }
            const t = Math.atan2(next.x - v.position.x, next.z - v.position.z) - v.rotation.y;
            const diff = Math.atan2(Math.sin(t), Math.cos(t));
            v.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt);
            if (Math.abs(diff) < 0.5) {
                for (const w of v.wheels) w.rotation.x += dt * 6;
                if (Math.random() < dt * 8) game.effects.puff(v.position.clone().setY(v.position.y + 0.2), 0x8a7a58, 1, 0.9, 2.5);
                const nx = v.position.x + Math.sin(v.rotation.y) * dt * 2.2, nz = v.position.z + Math.cos(v.rotation.y) * dt * 2.2;
                if (trenchDist(nx, nz) > 3.4) { v.position.x = nx; v.position.z = nz; }
                else d.think = Math.min(d.think, 1);
                
            }
        }
    };
}
