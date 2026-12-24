import { SOLDIER } from './config.js';

const COLLIDE = SOLDIER.radius * 2;
const SEP_RANGE = 1.1;

export function updateMovement(game, dt) {
    const units = game.soldiers.filter(s => !s.userData.dead && !s.userData.downed);
    for (const s of units) s.userData.moving = false;

    for (const s of units) {
        const d = s.userData;
        if (!d.path) { d.stuckTimer = 0; continue; }

        while (d.path.length && Math.hypot(d.path[0].x - s.position.x, d.path[0].z - s.position.z) < 0.3) d.path.shift();
        if (!d.path.length) { d.path = null; d.arrived = true; continue; }

        const wp = d.path[0];
        let dx = wp.x - s.position.x, dz = wp.z - s.position.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;

        let sx = 0, sz = 0;
        for (const o of units) {
            if (o === s) continue;
            const ox = s.position.x - o.position.x, oz = s.position.z - o.position.z;
            const dist = Math.hypot(ox, oz);
            if (dist > 0.001 && dist < SEP_RANGE) {
                const w = (SEP_RANGE - dist) / SEP_RANGE;
                sx += (ox / dist) * w;
                sz += (oz / dist) * w;
            }
        }

        const speed = d.speed * (d.suppressed > 0 ? 0.7 : 1);
        let vx = dx * speed + sx * 1.4, vz = dz * speed + sz * 1.4;
        const vl = Math.hypot(vx, vz);
        if (vl > speed) { vx = (vx / vl) * speed; vz = (vz / vl) * speed; }

        const ox = s.position.x, oz = s.position.z;
        const nx = ox + vx * dt, nz = oz + vz * dt;
        if (game.nav.walkAt(nx, nz)) { s.position.x = nx; s.position.z = nz; }
        else if (game.nav.walkAt(nx, oz)) s.position.x = nx;
        else if (game.nav.walkAt(ox, nz)) s.position.z = nz;

        const moved = Math.hypot(s.position.x - ox, s.position.z - oz);
        d.moving = moved > 0.0005;
        if (d.moving) s.rotation.y = Math.atan2(vx, vz);

        if (moved < speed * dt * 0.25) d.stuckTimer += dt; else d.stuckTimer = 0;
        if (d.stuckTimer > 1.2) {
            d.stuckTimer = 0;
            d.path = null;
            d.repathCd = 0;
            d.stuckCount = (d.stuckCount || 0) + 1;
            if (d.stuckCount >= 3) { d.stuckCount = 0; d.arrived = true; }
        }
    }

    for (let i = 0; i < units.length; i++) {
        for (let j = i + 1; j < units.length; j++) {
            const a = units[i], b = units[j];
            const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist >= COLLIDE || dist < 1e-4) continue;
            const push = COLLIDE - dist;
            const nx = dx / dist, nz = dz / dist;
            const am = a.userData.moving, bm = b.userData.moving;
            const pa = am && !bm ? push : am && bm ? push / 2 : bm ? 0 : push / 2;
            const pb = bm && !am ? push : am && bm ? push / 2 : am ? 0 : push / 2;
            if (pa > 0 && game.nav.walkAt(a.position.x - nx * pa, a.position.z - nz * pa)) {
                a.position.x -= nx * pa; a.position.z -= nz * pa;
            }
            if (pb > 0 && game.nav.walkAt(b.position.x + nx * pb, b.position.z + nz * pb)) {
                b.position.x += nx * pb; b.position.z += nz * pb;
            }
        }
    }
}
