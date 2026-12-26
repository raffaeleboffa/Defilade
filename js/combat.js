import * as THREE from 'three';
import { SOLDIER } from './config.js';
import { releaseCover } from './soldier.js';

const label = d => `${d.team === 'blue' ? 'Alleato' : 'Nemico'} #${d.id}`;

export function fireAt(game, shooter, target) {
    const sd = shooter.userData, td = target.userData;
    const dist = shooter.position.distanceTo(target.position);
    let p = 0.42 - (dist / SOLDIER.fireRange) * 0.25;
    if (sd.role === 'cecchino') p = 0.75;
    if (sd.role === 'mitragliere') p *= 0.6;
    if (td.anim.prone > 0.5) p *= 0.6;
    if (td.inCover) p *= 0.5;
    if (sd.moving) p *= 0.55;
    if (td.moving) p *= 0.8;
    if (sd.suppressed > 0) p *= 0.6;
    p = Math.min(0.9, Math.max(0.06, p));
    const hit = Math.random() < p;

    const from = new THREE.Vector3(shooter.position.x, sd.inCover ? 0.9 : 1.3, shooter.position.z);
    const to = new THREE.Vector3(target.position.x, td.downed || td.anim.prone > 0.5 ? 0.3 : td.inCover ? 0.8 : 1.0, target.position.z);
    if (!hit) {
        const spread = 1 + dist * 0.06;
        to.x += (Math.random() * 2 - 1) * spread;
        to.z += (Math.random() * 2 - 1) * spread;
    }
    game.effects.tracer(from, to, sd.team === 'blue' ? 0xffd27a : 0xff6a4a);
    game.effects.impact(to, hit ? 0x8a2a1e : 0xb8aa84);
    sd.recoil = 1;

    td.suppressed = Math.max(td.suppressed, SOLDIER.suppressTime);
    for (const o of game.soldiers) {
        const od = o.userData;
        if (od.team !== td.team || od.dead || od.downed || o === target) continue;
        if (Math.hypot(o.position.x - to.x, o.position.z - to.z) < 2.2) od.suppressed = Math.max(od.suppressed, 1.2);
    }
    if (hit) damage(game, target, Math.random() < 0.12 ? 200 : sd.role === 'cecchino' ? 95 : 45 + Math.random() * 35, shooter);
    return hit;
}

export function damage(game, s, amount, source) {
    const d = s.userData;
    if (d.dead) return;
    d.health -= amount;
    if (source) {
        const x = s.position.x - source.position.x, z = s.position.z - source.position.z, l = Math.hypot(x, z) || 1;
        const force = amount > 90 ? 6 : 2;
        d.kx = x / l * force; d.kz = z / l * force;
        if (!d.downed) d.fallDir = x * Math.sin(s.rotation.y) + z * Math.cos(s.rotation.y) > 0 ? 1 : -1;
        if (amount > 90) d.vy = 4;
    }
    d.hitFlash = 1;
    if (d.downed) { kill(game, s, source); return; }
    if (d.health <= 0) { const morto = d.health < -20 || Math.random() < 0.4; d.health = 0; if (morto) kill(game, s, source); else down(game, s); }
}

export function down(game, s) {
    const d = s.userData;
    d.downed = true;
    d.downTimer = SOLDIER.downedTime;
    d.order = null;
    d.path = null;
    d.goal = null;
    d.enemy = null;
    d.inCover = false;
    d.coverPoint = null;
    releaseCover(game, s);
    game.log(`${label(d)} è a terra: serve un soccorso!`, 'warn');
}

export function revive(game, s) {
    const d = s.userData;
    d.downed = false;
    d.downTimer = 0;
    d.health = SOLDIER.reviveHealth;
    d.rescuer = null;
    game.log(`${label(d)} è stato soccorso.`, 'good');
}

export function kill(game, s, source) {
    const d = s.userData;
    if (d.dead) return;
    d.dead = true;
    d.downed = true;
    d.downTimer = 0;
    d.order = null;
    d.path = null;
    d.goal = null;
    d.enemy = null;
    d.inCover = false;
    releaseCover(game, s);
    d.rig.materials.forEach(m => m.color.multiplyScalar(0.6));
    d.rig.modelBody?.userData.modelMaterials?.forEach(m => m.color.multiplyScalar(0.6));
    game.stats[d.team].lost++;
    if (source) game.stats[source.userData.team].kills++;
    game.log(`${label(d)} è caduto.`, 'bad');
}
