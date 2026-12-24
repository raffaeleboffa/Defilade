import * as THREE from 'three';
import { FORMATION_SPACING } from './config.js';
import { releaseCover } from './soldier.js';

const alive = u => !u.userData.dead && !u.userData.downed;

function slotOffsets(kind, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
        if (kind === 'line') out.push({ lat: (i - (n - 1) / 2) * FORMATION_SPACING, back: 0 });
        else if (kind === 'column') out.push({ lat: 0, back: i * FORMATION_SPACING });
        else if (i === 0) out.push({ lat: 0, back: 0 });
        else {
            const rank = Math.ceil(i / 2), side = i % 2 ? -1 : 1;
            out.push({ lat: side * rank * FORMATION_SPACING, back: rank * FORMATION_SPACING });
        }
    }
    return out;
}

function clearState(game, u) {
    const d = u.userData;
    releaseCover(game, u);
    d.inCover = false;
    d.coverPoint = null;
    d.path = null;
    d.goal = null;
    d.arrived = false;
    d.fails = 0;
    d.repathCd = 0;
}

export function issueMove(game, units, dest, formation) {
    const list = units.filter(alive);
    if (!list.length) return;
    const c = new THREE.Vector3();
    for (const u of list) c.add(u.position);
    c.divideScalar(list.length);

    const fwd = new THREE.Vector3(dest.x - c.x, 0, dest.z - c.z);
    if (fwd.lengthSq() < 0.25) fwd.set(list[0].userData.team === 'blue' ? 1 : -1, 0, 0);
    fwd.normalize();
    const right = new THREE.Vector3(fwd.z, 0, -fwd.x);

    const ordered = list.slice().sort((a, b) => formation === 'line'
        ? a.position.dot(right) - b.position.dot(right)
        : a.position.distanceToSquared(dest) - b.position.distanceToSquared(dest));
    const slots = slotOffsets(formation, list.length);

    ordered.forEach((u, i) => {
        const o = slots[i];
        const p = dest.clone().addScaledVector(right, o.lat).addScaledVector(fwd, -o.back);
        const snapped = game.nav.nearestWalkable(p.x, p.z) || dest.clone();
        clearState(game, u);
        u.userData.order = { type: 'move', point: snapped };
    });
}

export function issueAttack(game, units, target) {
    for (const u of units.filter(alive)) {
        clearState(game, u);
        u.userData.order = { type: 'attack', target };
    }
}

export function issueHold(game, units) {
    for (const u of units.filter(alive)) {
        clearState(game, u);
        u.userData.order = { type: 'hold' };
    }
}

export function issueStop(game, units) {
    for (const u of units) {
        clearState(game, u);
        u.userData.order = null;
    }
}
