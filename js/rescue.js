import * as THREE from 'three';
import { heightAt } from './world.js';
import { revive } from './combat.js';

const free = s => !s.userData.dead && !s.userData.downed && !s.userData.busy && !s.userData.manual && s.userData.team === 'blue';
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function createRescue(game, medics) {
    const jobs = [];
    function walk(s, to) {
        const d = s.userData;
        d.order = null;
        if (!d.path) d.path = game.nav.findPath(s.position, to);
    }
    function end(j) {
        for (const s of [j.a, j.b]) Object.assign(s.userData, { busy: false, path: null, follow: null, kneel: false, carry: false, drag: false, speed: 2.8 });
        Object.assign(j.p.userData, { carried: false, rescuer: null, claimed: false });
        game.scene.remove(j.bed);
        jobs.splice(jobs.indexOf(j), 1);
    }
    function sendBack(s, to) {
        const point = game.nav.nearestWalkable(to.x, to.z);
        Object.assign(s.userData, { manual: false, path: null, goal: null, repathCd: 0, fails: 0, stuckCount: 0, inCover: false, coverPoint: null, rescueTarget: null, mark: null,
            order: point ? { type: 'move', point, auto: true } : null });
    }
    return function update(dt) {
        for (const p of game.soldiers) {
            const d = p.userData;
            if (!d.ward) continue;
            if (d.dead) { d.ward = 0; continue; }
            d.downTimer = 30;
            if ((d.ward -= dt) > 0) continue;
            d.ward = 0;
            d.claimed = false;
            revive(game, p);
            d.health = 100;
            sendBack(p, d.back);
        }
        for (const p of game.soldiers) {
            const d = p.userData;
            if (d.team !== 'blue' || !d.downed || d.dead || d.claimed || !medics.length) continue;
            const [a, b] = game.soldiers.filter(free).sort((u, v) => dist(u.position, p.position) - dist(v.position, p.position));
            if (!b || dist(a.position, p.position) > 45) continue;
            a.userData.busy = b.userData.busy = d.claimed = true;
            a.userData.path = b.userData.path = null;
            d.rescuer = a;
            const bed = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 2.9), new THREE.MeshStandardMaterial({ color: 0xcfc6a8 }));
            bed.visible = false;
            for (const k of [-1, 1]) {
                const pole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 4.1), new THREE.MeshStandardMaterial({ color: 0x5a4329 }));
                pole.position.x = k * 0.6; bed.add(pole);
            }
            game.scene.add(bed);
            jobs.push({ a, b, p, bed });
        }
        for (const j of [...jobs]) {
            const { a, b, p, bed } = j, d = p.userData;
            const lost = s => s.userData.dead || s.userData.downed || s.userData.order;
            if (d.dead || !d.downed || lost(a) || lost(b)) { end(j); continue; }
            d.downTimer = 30; // stabilizzato
            if (!d.carried) {
                if (!a.userData.drag) walk(a, p.position);
                walk(b, p.position);
                const near = a.userData.drag || dist(a.position, p.position) < 2.2;
                if (near && dist(b.position, p.position) >= 3.5) {
                    if (!a.userData.drag) { a.userData.path = null; j.back ??= a.position.clone(); }
                    Object.assign(a.userData, { drag: true, kneel: false, speed: 1.1 });
                    const h = [...medics].sort((u, v) => dist(u, a.position) - dist(v, a.position))[0];
                    walk(a, new THREE.Vector3(h.x, 0, h.z + 3));
                    const fx = Math.sin(a.rotation.y), fz = Math.cos(a.rotation.y);
                    p.position.set(a.position.x - fx * 2.1, 0, a.position.z - fz * 2.1);
                    p.rotation.y = a.rotation.y + Math.PI;
                    d.fallDir = -1;
                    if ((j.re = (j.re || 0) + dt) > 1) { j.re = 0; b.userData.path = null; }
                    if (dist(a.position, h) < 5) {
                        const back = j.back;
                        end(j);
                        Object.assign(d, { claimed: true, ward: 30, back });
                        for (const s of [a, b]) sendBack(s, back);
                    }
                    continue;
                }
                if (a.userData.drag) Object.assign(a.userData, { drag: false, path: null });
                if (dist(a.position, p.position) < 2.2 && dist(b.position, p.position) < 3.5) {
                    j.t = (j.t || 0) + dt;
                    for (const s of [a, b]) {
                        Object.assign(s.userData, { path: null, kneel: true });
                        s.rotation.y = Math.atan2(p.position.x - s.position.x, p.position.z - s.position.z);
                    }
                    if (j.t > 1) {
                        d.carried = bed.visible = true; d.fallDir = -1; j.back ??= a.position.clone();
                        for (const s of [a, b]) Object.assign(s.userData, { kneel: false, carry: true, speed: 2.6 });
                    }
                }
                continue;
            }
            const m = [...medics].sort((u, v) => dist(u, a.position) - dist(v, a.position))[0];
            walk(a, new THREE.Vector3(m.x, 0, m.z + 3));
            const fx = Math.sin(a.rotation.y), fz = Math.cos(a.rotation.y);
            p.position.set(a.position.x - fx * 0.7, 0, a.position.z - fz * 0.7);
            b.position.set(a.position.x - fx * 3.4, 0, a.position.z - fz * 3.4);
            b.userData.anim.clock = a.userData.anim.clock + Math.PI;
            p.rotation.y = b.rotation.y = a.rotation.y;
            b.userData.path = null;
            b.userData.follow = a;
            const bx = a.position.x - fx * 1.7, bz = a.position.z - fz * 1.7;
            const ya = heightAt(a.position.x, a.position.z), yb = heightAt(b.position.x, b.position.z);
            const tilt = Math.atan2(yb - ya, 3.4);
            bed.position.set(bx, (ya + yb) / 2 + 0.88 + Math.abs(Math.sin(a.userData.anim.clock)) * 0.04, bz);
            bed.rotation.order = 'YXZ';
            bed.rotation.set(tilt, a.rotation.y, 0);
            d.bedY = ya + (yb - ya) * (0.7 / 3.4) + 0.7;
            d.bedPitch = tilt;
            if (dist(a.position, m) < 5) {
                end(j);
                Object.assign(d, { claimed: true, ward: 30, back: j.back });
                p.position.set(m.x + Math.random() * 4 - 2, 0, m.z + 3);
                for (const s of [a, b]) sendBack(s, j.back);
            }
        }
    };
}
