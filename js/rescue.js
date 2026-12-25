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
        for (const s of [j.a, j.b]) Object.assign(s.userData, { busy: false, path: null, follow: null });
        Object.assign(j.p.userData, { carried: false, rescuer: null, claimed: false });
        game.scene.remove(j.bed);
        jobs.splice(jobs.indexOf(j), 1);
    }
    function sendBack(s, to) {
        const point = game.nav.nearestWalkable(to.x, to.z);
        Object.assign(s.userData, { manual: false, path: null, goal: null, repathCd: 0,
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
            const bed = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 2.4), new THREE.MeshStandardMaterial({ color: 0xcfc6a8 }));
            bed.visible = false;
            game.scene.add(bed);
            jobs.push({ a, b, p, bed });
        }
        for (const j of [...jobs]) {
            const { a, b, p, bed } = j, d = p.userData;
            const lost = s => s.userData.dead || s.userData.downed || s.userData.order;
            if (d.dead || !d.downed || lost(a) || lost(b)) { end(j); continue; }
            d.downTimer = 30; // stabilizzato
            if (!d.carried) {
                walk(a, p.position); walk(b, p.position);
                if (dist(a.position, p.position) < 2) { d.carried = bed.visible = true; j.back = a.position.clone(); a.userData.path = null; }
                continue;
            }
            const m = [...medics].sort((u, v) => dist(u, a.position) - dist(v, a.position))[0];
            walk(a, new THREE.Vector3(m.x, 0, m.z + 3));
            const fx = Math.sin(a.rotation.y), fz = Math.cos(a.rotation.y);
            p.position.set(a.position.x - fx * 1.4, 0, a.position.z - fz * 1.4);
            b.position.set(a.position.x - fx * 2.8, 0, a.position.z - fz * 2.8);
            p.rotation.y = b.rotation.y = a.rotation.y;
            b.userData.path = null;
            b.userData.follow = a;
            bed.position.set(p.position.x, heightAt(p.position.x, p.position.z) + 0.85, p.position.z);
            bed.rotation.y = a.rotation.y;
            if (dist(a.position, m) < 5) {
                end(j);
                Object.assign(d, { claimed: true, ward: 30, back: j.back });
                p.position.set(m.x + Math.random() * 4 - 2, 0, m.z + 3);
                for (const s of [a, b]) sendBack(s, j.back);
            }
        }
    };
}
