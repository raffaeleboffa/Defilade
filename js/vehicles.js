import * as THREE from 'three';
import { BASES } from './config.js';
import { heightAt } from './world.js';
import { damage } from './combat.js';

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
                w.rotation.z = Math.PI / 2; w.position.set(k * 1.52, 0.45, i * 0.95); g.add(w);
            }
        }
        box(turret, paint, 1.8, 0.7, 2, 0, 0, 0);
        box(turret, dark, 0.22, 0.22, 2.8, 0, 0.05, 2.2);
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
            if (d.hp <= 0) {
                if (Math.random() < dt * 4) game.effects.puff(v.position.clone().setY(v.position.y + 2), 0x333333, 2, 1.8, 1);
                continue;
            }
            const foes = game.soldiers.filter(s => s.userData.team !== d.team && !s.userData.dead && !s.userData.downed);
            const target = [...list.filter(o => o.userData.team !== d.team && o.userData.hp > 0), ...foes]
                .find(o => flat(o.position, v.position) < 40);
            d.cd -= dt; d.at -= dt;
            // fanteria nemica vicina: razzo anticarro
            const rocket = d.at <= 0 && foes.find(s => flat(s.position, v.position) < 18);
            if (rocket) {
                d.at = 7;
                game.effects.tracer(rocket.position.clone().setY(1.3), v.position.clone().setY(1.4), 0xffaa33);
                if (Math.random() < 0.6) hurt(v, 80);
            }
            if (target) {
                const a = Math.atan2(target.position.x - v.position.x, target.position.z - v.position.z) - v.rotation.y;
                const t = a - d.turret.rotation.y, diff = Math.atan2(Math.sin(t), Math.cos(t));
                d.turret.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.5);
                if (Math.abs(diff) < 0.1 && d.cd <= 0) {
                    d.cd = 6;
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
                d.path = game.time > 40 ? game.nav.findPath(v.position, { x: goal.x, z: v.position.z * 0.6 }) : null;
            }
            const next = d.path?.[0];
            if (!next) continue;
            const dist = flat(next, v.position);
            if (dist < 1) { d.path.shift(); continue; }
            const t = Math.atan2(next.x - v.position.x, next.z - v.position.z) - v.rotation.y;
            const diff = Math.atan2(Math.sin(t), Math.cos(t));
            v.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt);
            if (Math.abs(diff) < 0.5) {
                v.position.x += Math.sin(v.rotation.y) * dt * 2.2;
                v.position.z += Math.cos(v.rotation.y) * dt * 2.2;
            }
        }
    };
}
