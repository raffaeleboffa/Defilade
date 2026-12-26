import { SOLDIER } from './config.js';

export function updateMovement(game, dt) {
    const units = game.soldiers.filter(s => !s.userData.dead && !s.userData.downed );
    for (const s of game.soldiers) s.userData.moving = false;
    const nav = game.nav;
    for (const s of units) {
        const d = s.userData;
        d.moving = false;
        // liberazione se finito dentro un ostacolo
        if (!nav.walkAt(s.position.x, s.position.z)) {
            const p = nav.nearestWalkable(s.position.x, s.position.z);
            if (p) s.position.lerp(p, Math.min(1, dt * 6));
            continue;
        }
        let sx = 0, sz = 0;
        for (const o of units) {
            if (o === s) continue;
            const x = s.position.x - o.position.x, z = s.position.z - o.position.z, l = Math.hypot(x, z);
            if (l > 0.001 && l < 0.7) { const w = (0.7 - l) / l; sx += x * w; sz += z * w; }
        }
        for (const v of game.vehicles || []) {
            const x = s.position.x - v.position.x, z = s.position.z - v.position.z, l = Math.hypot(x, z);
            const sn = Math.sin(v.rotation.y), cs = Math.cos(v.rotation.y);
            const fwd = x * sn + z * cs, lat = x * cs - z * sn;
            if (l < 8 && fwd > -3.5 && fwd < 7 && Math.abs(lat) < 3) {
                const k = (lat < 0 ? -1 : 1) * 4;
                sx += cs * k; sz -= sn * k;
            }
        }
        let vx = 0, vz = 0;
        if (d.path) {
            while (d.path.length && Math.hypot(d.path[0].x - s.position.x, d.path[0].z - s.position.z) < (d.path.length > 1 ? 0.45 : 0.9)) d.path.shift();
            if (!d.path.length) { d.path = null; d.arrived = true; d.stuckCount = 0; }
            else {
                const x = d.path[0].x - s.position.x, z = d.path[0].z - s.position.z, l = Math.hypot(x, z);
                const speed = d.speed * (d.suppressed > 0 ? 0.75 : 1) * (d.health < 50 ? 0.75 : 1) * (d.sprint ? 1.5 : 1)
                    * (game.world.blocked[Math.floor(s.position.x + 260) * 520 + Math.floor(s.position.z + 260)] === 2 ? 0.85 : 1);
                vx = x / l * speed; vz = z / l * speed;
            }
        }
        // se continua a invertire la marcia, si ferma un attimo
        d.sT = (d.sT || 0) + dt;
        if (d.sT > 0.3) {
            const ax = s.position.x - (d.lx ?? s.position.x), az = s.position.z - (d.lz ?? s.position.z);
            d.flip = ax * (d.ax || 0) + az * (d.az || 0) < -0.02 ? (d.flip || 0) + 1 : Math.max(0, (d.flip || 0) - 0.25);
            Object.assign(d, { sT: 0, ax, az, lx: s.position.x, lz: s.position.z });
            if (d.flip >= 2) { d.flip = 0; d.fermo = 2; }
        }
        if (d.fermo > 0) { d.fermo -= dt; vx = vz = 0; }
        const walking = vx || vz;
        vx += sx * (walking ? 1.2 : 0.7); vz += sz * (walking ? 1.2 : 0.7);
        const blend = Math.min(1, dt * 9);
        vx = d.vx = (d.vx || 0) + (vx - (d.vx || 0)) * blend;
        vz = d.vz = (d.vz || 0) + (vz - (d.vz || 0)) * blend;
        const x = s.position.x, z = s.position.z, nx = x + vx * dt, nz = z + vz * dt;
        if (nav.walkAt(nx, nz)) s.position.set(nx, 0, nz);
        else if (nav.walkAt(nx, z)) s.position.x = nx;
        else if (nav.walkAt(x, nz)) s.position.z = nz;
        const moved = Math.hypot(s.position.x - x, s.position.z - z);
        d.moving = !!walking && moved > 0.001;
        const low = game.world.blocked[Math.floor(s.position.x + 260) * 520 + Math.floor(s.position.z + 260)] === 2;
        d.jumpT = low ? 0.3 : Math.max(0, (d.jumpT || 0) - dt);
        if (low && d.moving && !d.jump && !(d.jumpCd > game.time)) { d.vj = 3.2; d.jumpCd = game.time + 2; }
        d.vj = (d.vj || 0) - 14 * dt;
        d.jump = Math.max(0, (d.jump || 0) + d.vj * dt);
        if (d.moving) {
            const turn = Math.atan2(s.position.x - x, s.position.z - z) - s.rotation.y;
            s.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 10);
        }
        d.stuckTimer = walking && moved < d.speed * dt * 0.2 ? d.stuckTimer + dt : 0;
        if (d.stuckTimer > 0.8) {
            d.stuckTimer = 0;
            const side = d.id % 2 ? 1 : -1;
            const p = nav.nearestWalkable(x + Math.cos(s.rotation.y) * side * 2, z - Math.sin(s.rotation.y) * side * 2);
            if (p && d.path) d.path.unshift(p);
            if (++d.stuckCount > 4) { d.stuckCount = 0; d.path = null; d.arrived = true; }
        }
    }
}
