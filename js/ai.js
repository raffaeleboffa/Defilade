import * as THREE from 'three';
import { recover } from './cura.js';
import { SOLDIER, BASES, BASE_RADIUS, MAP_SIZE, AI_ADVANCE_DELAY } from './config.js';
import { hasLOS, cellOf, cellCenter } from './world.js';
import { fireAt, revive, kill } from './combat.js';
import { reserveCover, releaseCover } from './soldier.js';

const alive = s => !s.userData.dead && !s.userData.downed;
const eyeOf = s => (s.userData.inCover && s.userData.fireCd > 0.18 ? SOLDIER.eyeCover : SOLDIER.eyeStand);

export function canSee(game, a, b) {
    return hasLOS(game.world, a.position.x, a.position.z, eyeOf(a), b.position.x, b.position.z, eyeOf(b));
}

function canShoot(game, s, t) {
    return s.position.distanceTo(t.position) <= (s.userData.role === 'cecchino' ? 75 : SOLDIER.fireRange) && canSee(game, s, t);
}

function shoot(game, s, t) {
    const d = s.userData;
    if (!d.path) s.rotation.y = Math.atan2(t.position.x - s.position.x, t.position.z - s.position.z);
    if (d.fireCd > 0) return;
    d.fireCd = SOLDIER.fireCooldown * (0.85 + Math.random() * 0.3) * ({ cecchino: 3, mitragliere: 0.3 }[d.role] ?? 1);
    const mag = { mitragliere: 150, cecchino: 10 }[d.role] ?? 30;
    d.ammo = (d.ammo ?? mag) - 1;
    if (d.ammo <= 0) { d.ammo = mag; d.fireCd = d.role === 'mitragliere' ? 4 : 2; } // ricarica al riparo
    fireAt(game, s, t);
}

function stop(s) {
    s.userData.path = null;
    s.userData.goal = null;
}

function moveTo(game, s, point) {
    const d = s.userData;
    if (d.path && d.goal && d.goal.distanceToSquared(point) < 1.0) return true;
    if (d.repathCd > 0 || game.pathBudget <= 0) return false;
    d.goal = point.clone();
    d.repathCd = 0.6;
    game.pathBudget--;
    const path = game.nav.findPath(s.position, point);
    if (!path || path.length === 0) {
        d.path = null;
        d.goal = null;
        d.fails++;
        return false;
    }
    d.path = path;
    d.fails = 0;
    return true;
}

function scanEnemy(game, s) {
    const d = s.userData;
    const max = d.role === 'cecchino' ? 80 : SOLDIER.sightRange;
    const near = [];
    for (const o of game.soldiers) {
        if (o.userData.team === d.team || !alive(o)) continue;
        const dist = s.position.distanceTo(o.position);
        if (dist < max) near.push({ o, dist });
    }
    near.sort((a, b) => a.dist - b.dist);
    return near.find(({ o }) => hasLOS(game.world, s.position.x, s.position.z, SOLDIER.eyeStand, o.position.x, o.position.z, eyeOf(o)))?.o ?? null;
}

function findCover(game, s, threat) {
    const sx = cellOf(s.position.x), sz = cellOf(s.position.z);
    const tp = threat.position;
    let best = null, bestScore = -Infinity;
    const R = 16;
    for (let dx = -R; dx <= R; dx++) {
        for (let dz = -R; dz <= R; dz++) {
            const cx = sx + dx, cz = sz + dz;
            if (!game.nav.walkCell(cx, cz) || game.world.blocked[cx * MAP_SIZE + cz]) continue;
            const owner = game.reserved.get(cx * MAP_SIZE + cz);
            if (owner && owner !== s) continue;
            const px = cellCenter(cx), pz = cellCenter(cz);
            const dThreat = Math.hypot(px - tp.x, pz - tp.z);
            if (dThreat < 4) continue;
            if (hasLOS(game.world, tp.x, tp.z, SOLDIER.eyeStand, px, pz, SOLDIER.eyeCover)) continue;
            const dMe = Math.hypot(px - s.position.x, pz - s.position.z);
            if (!hasLOS(game.world, tp.x, tp.z, SOLDIER.eyeStand, px, pz, SOLDIER.eyeStand)) continue;
            if ([...game.reserved].some(([k, u]) => u !== s && Math.hypot(cellCenter(Math.floor(k / MAP_SIZE)) - px, cellCenter(k % MAP_SIZE) - pz) < 1.6)) continue;
            const score = -dMe + Math.min(dThreat, 15) * 0.2;
            if (score > bestScore) { bestScore = score; best = new THREE.Vector3(px, 0, pz); }
        }
    }
    return best;
}

function leaveCover(game, s) {
    const d = s.userData;
    d.inCover = false;
    d.coverPoint = null;
    d.coverWait = game.time + 6;
    releaseCover(game, s);
}

function releaseRescue(s) {
    const d = s.userData;
    if (d.rescueTarget && d.rescueTarget.userData.rescuer === s) d.rescueTarget.userData.rescuer = null;
    d.rescueTarget = null;
    d.rescueProgress = 0;
}

function handleRescue(game, s, dt) {
    const d = s.userData;
    let t = d.rescueTarget;
    if (t && (t.userData.dead || !t.userData.downed || t.userData.ward)) { releaseRescue(s); t = null; }
    if (!t) {
        let best = null, bestDist = 30;
        for (const o of game.soldiers) {
            const od = o.userData;
            if (od.team !== d.team || !od.downed || od.dead || od.ward || (od.rescuer && od.rescuer !== s)) continue;
            const dist = s.position.distanceTo(o.position);
            if (dist < bestDist) { best = o; bestDist = dist; }
        }
        if (!best) return false;
        t = best;
        d.rescueTarget = t;
        d.rescueProgress = 0;
        t.userData.rescuer = s;
    }
    if (s.position.distanceTo(t.position) <= SOLDIER.rescueRange) {
        stop(s);
        d.rescueProgress += dt * (d.role === 'medico' ? 2.5 : 1);
        d.kneel = true;
        if (d.rescueProgress >= SOLDIER.rescueTime) { revive(game, t); releaseRescue(s); }
    } else {
        moveTo(game, s, t.position);
    }
    return true;
}

function updateDowned(game, s, dt) {
    const d = s.userData;
    if (d.rescuer && !alive(d.rescuer)) d.rescuer = null;
    d.downTimer -= dt;
    if (d.downTimer <= 0) kill(game, s, null);
}

export function updateAI(game, s, dt) {
    const d = s.userData;
    if (d.dead) return;
    if (d.downed) { updateDowned(game, s, dt); return; }
    if (recover(game, s, dt)) return;

    d.fireCd -= dt;
    d.suppressed = Math.max(0, d.suppressed - dt);
    d.repathCd -= dt;
    d.scanTimer -= dt;
    if (d.scanTimer <= 0) { d.scanTimer = 0.2;
        const seen = scanEnemy(game, s);
        if (seen) { d.enemy = seen; d.seenAt = game.time; }
        else if (d.enemy && (game.time - d.seenAt > 4 || s.position.distanceTo(d.enemy.position) > 90)) d.enemy = null;
        if (d.enemy) for (const o of game.soldiers)
            if (o.userData.team === d.team && o.position.distanceTo(s.position) < 30)
                o.userData.alert = { p: d.enemy.position.clone(), t: game.time };
    }
    if (d.enemy && !alive(d.enemy)) d.enemy = null;
    if (d.enemy) d.lastSeen = game.time;
    const arrived = d.arrived;
    d.arrived = false;
    const enemy = d.enemy;
    d.sprint = d.healing = d.kneel = false;
    if (d.role === 'medico') for (const o of game.soldiers)
        if (o.userData.team === d.team && alive(o) && o.position.distanceTo(s.position) < 6) o.userData.health = Math.min(100, o.userData.health + dt * 4);
    if (d.role !== 'anticarro' && !d.guard && (!d.order || d.order.auto) && !(d.danger?.until > game.time)) {
        const tank = (game.vehicles || []).find(v => v.userData.hp > 0 && v.userData.team !== d.team && v.position.distanceTo(s.position) < 22);
        if (tank) {
            const ang = Math.atan2(s.position.x - tank.position.x, s.position.z - tank.position.z) + (d.id % 5 - 2) * 0.55;
            d.danger = { until: game.time + 2, to: s.position.clone().set(s.position.x + Math.sin(ang) * 10, 0, s.position.z + Math.cos(ang) * 10) };
            d.diveT = 0.7; d.inCover = false; d.coverPoint = null; releaseCover(game, s);
        }
    }
    if (d.danger && game.time < d.danger.until) { d.sprint = true; moveTo(game, s, d.danger.to); return; }
    const free = !d.order || d.order.auto;
    if (free && enemy && d.health < 35) {
        const back = s.position.clone();
        back.x += d.team === 'blue' ? -14 : 14;
        d.order = null; d.sprint = true; leaveCover(game, s);
        moveTo(game, s, back);
        return;
    }
    if (free && !enemy && d.health < 65 && game.time - d.lastSeen > 5) {
        d.order = null; d.healing = true; stop(s);
        d.health += dt * 6;
        return;
    }

    if (d.order) {
        const o = d.order;
        if (o.type === 'hold') {
            stop(s);
            if (enemy && canShoot(game, s, enemy)) shoot(game, s, enemy);
            return;
        }
        if (o.type === 'move') {
            if (arrived || s.position.distanceTo(o.point) < 0.5 || (o.auto && !o.officer && enemy && canShoot(game, s, enemy))) {
                d.order = null;
            } else {
                moveTo(game, s, o.point);
                if (d.fails > 3) { d.order = null; d.fails = 0; stop(s); }
                else {
                    if (enemy && canShoot(game, s, enemy)) shoot(game, s, enemy);
                    return;
                }
            }
        } else if (o.type === 'attack') {
            const t = o.target;
            if (!t || !alive(t)) { d.order = null; stop(s); }
            else {
                if (canShoot(game, s, t)) { stop(s); shoot(game, s, t); }
                else {
                    moveTo(game, s, t.position);
                    if (d.fails > 3) { d.order = null; d.fails = 0; stop(s); }
                }
                return;
            }
        }
    }

    if (d.guard) {
        if (enemy && canShoot(game, s, enemy)) { stop(s); shoot(game, s, enemy); }
        else if (enemy || !handleRescue(game, s, dt)) stop(s);
        return;
    }

    const auto = d.team === 'red' ? game.time > AI_ADVANCE_DELAY : game.autoAdvance;

    if (enemy) {
        if (d.rescueTarget) releaseRescue(s);
        const dist = s.position.distanceTo(enemy.position);
        const danger = dist < 45 && !(d.assault > game.time);
        if (!d.inCover && !d.coverPoint && danger && !(d.coverWait > game.time)) {
            d.coverWait = game.time + 1.5;
            const cp = findCover(game, s, enemy);
            if (cp) { d.coverPoint = cp; reserveCover(game, s, cp); d.coverSince = game.time; }
        }
        if (d.coverPoint && !d.inCover) {
            if (arrived || s.position.distanceTo(d.coverPoint) < 1) {
                d.inCover = true;
                stop(s);
            } else {
                if (game.time - d.coverSince > 5) { leaveCover(game, s); return; }
                moveTo(game, s, d.coverPoint);
                if (d.fails > 3) { leaveCover(game, s); d.fails = 0; }
                return;
            }
        }
        if (d.inCover) {
            stop(s);
            if (canShoot(game, s, enemy)) { d.sawAt = game.time; shoot(game, s, enemy); }
            else if (d.fireCd <= 0 && game.time - (d.sawAt ?? 0) > 2.5) leaveCover(game, s);
            return;
        }
        // aggiramento del nemico riparato
        if (enemy.userData.inCover && d.id % 3 === 0 && d.health > 60 && dist > 9) {
            const k = (d.id % 2 ? 9 : -9) / dist;
            const side = enemy.position.clone();
            side.x += (enemy.position.z - s.position.z) * k;
            side.z -= (enemy.position.x - s.position.x) * k;
            if (!(d.flankUntil > game.time)) { d.flank = side; d.flankUntil = game.time + 4; }
            moveTo(game, s, d.flank);
            return;
        }
        if (canShoot(game, s, enemy)) { stop(s); shoot(game, s, enemy); return; }
        moveTo(game, s, enemy.position);
        return;
    }

    if (d.inCover) {
        if (game.time - d.lastSeen < 3) { stop(s); return; }
        leaveCover(game, s);
    }
    if (handleRescue(game, s, dt)) return;
    if (d.alert && game.time - d.alert.t < 12 && s.position.distanceTo(d.alert.p) > 8) { moveTo(game, s, d.alert.p); return; }

    if (auto) {
        const base = BASES[d.team === 'blue' ? 'red' : 'blue'];
        const target = new THREE.Vector3(base.x, 0, base.z);
        if (s.position.distanceTo(target) > BASE_RADIUS * 0.6) moveTo(game, s, target);
    }
}
