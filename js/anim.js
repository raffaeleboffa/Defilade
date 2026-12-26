import * as THREE from 'three';
import { BASES } from './config.js';
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const a = V(), b = V(), dir = V(), q = Q(), w = Q(), pq = Q(), UP = new THREE.Vector3(0, 1, 0);

// ruota l'osso finché punta verso la direzione del giunto procedurale
function aim(bones, name, child, joint, y) {
    const o = bones.get(name), c = bones.get(child);
    if (!o || !c) return;
    o.updateWorldMatrix(true, true);
    o.getWorldPosition(a); c.getWorldPosition(b);
    dir.set(0, y, 0).applyQuaternion(joint.getWorldQuaternion(q));
    w.setFromUnitVectors(b.sub(a).normalize(), dir);
    o.getWorldQuaternion(q).premultiply(w);
    o.quaternion.copy(o.parent.getWorldQuaternion(pq).invert().multiply(q));
}

export function retarget(s, dt) {
    const d = s.userData, r = d.rig, m = r.modelBody, bones = m.userData.bones;
    if (!bones) return;
    const u = m.userData, lying = d.downed || d.dead, p = d.anim.prone, f = d.anim.fall;
    u.mixer?.stopAllAction();
    u.rest ??= new Map([...bones].map(([n, o]) => [n, o.quaternion.clone()]));
    u.hips ??= bones.get('Hips')?.position.clone();

    // passaggio in ginocchio mentre si sdraia o si rialza
    const mid = Math.max(Math.sin(p * Math.PI), lying ? 0 : Math.sin(f * Math.PI));
    // contraccolpo quando viene colpito
    const hit = Math.sin(Math.min(1, d.hitFlash) * Math.PI), side = d.id % 2 ? 1 : -1;
    r.upper.rotation.x -= hit * 0.5; r.upper.rotation.y += hit * side * 0.6; r.head.rotation.x -= hit * 0.4;
    for (let i = 0; i < 2; i++) {
        r.legs[i].rotation.x -= mid * 0.8 + hit * 0.35;
        r.knees[i].rotation.x += mid * 1.3 + hit * 0.7;
        r.arms[i].rotation.z += (i ? 1 : -1) * hit * 0.7;
    }
    actions(s, dt);
    if (d.drag) { // chino, braccia in basso sulle spalle del ferito
        r.upper.rotation.x = 0.55;
        for (let i = 0; i < 2; i++) { r.arms[i].rotation.set(-0.75, 0, 0); r.elbows[i].rotation.x = -0.15; }
    }

    m.position.copy(r.body.position); m.rotation.copy(r.body.rotation);
    if (d.drag) m.quaternion.premultiply(q.setFromAxisAngle(UP, Math.PI)); // cammina all'indietro
    for (const [n, o] of bones) o.quaternion.copy(u.rest.get(n));
    const hips = bones.get('Hips');
    s.updateWorldMatrix(true, true);
    // il modello può essere girato: le direzioni seguono lo stesso giro del trascinamento
    const yaw = s.rotation.y;
    if (d.drag) { s.rotation.y += Math.PI; s.updateWorldMatrix(true, true); }
    aim(bones, 'Spine', 'Spine1', r.upper, 1);
    aim(bones, 'Spine1', 'Spine2', r.upper, 1);
    aim(bones, 'Neck', 'Head', r.head, 1);
    aim(bones, 'Head', 'HeadTop_End', r.head, 1);
    ['Right', 'Left'].forEach((k, i) => {
        aim(bones, k + 'UpLeg', k + 'Leg', r.legs[i], -1);
        aim(bones, k + 'Leg', k + 'Foot', r.knees[i], -1);
        aim(bones, k + 'Arm', k + 'ForeArm', r.arms[i], -1);
        aim(bones, k + 'ForeArm', k + 'Hand', r.elbows[i], -1);
    });
    if (d.drag) { s.rotation.y = yaw; s.updateWorldMatrix(true, true); }

    // transizioni morbide dalla posa del fotogramma precedente
    const k = Math.min(1, dt * (hit > 0.1 ? 30 : 12));
    u.prev ??= new Map();
    for (const [n, o] of bones) {
        const last = u.prev.get(n);
        if (last) { o.quaternion.copy(last.slerp(o.quaternion, k)); } else u.prev.set(n, o.quaternion.clone());
    }

    // appoggio a terra: il piede (o ginocchio) più basso tocca il suolo, niente soldati sospesi
    if (hips && !lying && p < 0.3 && !d.carried && !(d.jump > 0.05) && !(d.air > 0)) {
        m.updateWorldMatrix(false, true);
        let low = Infinity;
        for (const n of ['LeftToeBase', 'RightToeBase', 'LeftLeg', 'RightLeg'])
            if (bones.get(n)) low = Math.min(low, bones.get(n).getWorldPosition(a).y);
        if (low < Infinity) {
            const fix = (s.position.y + 0.06 - low) / s.scale.y;
            u.drop = (u.drop ?? fix) + (fix - (u.drop ?? fix)) * k;
            m.position.y += u.drop;
        }
    }

    // fucile nella mano destra (in prima persona davanti agli occhi)
    const hand = bones.get('RightHand');
    if (!lying && hand) {
        if (r.rifle.parent !== s) s.add(r.rifle);
        s.updateWorldMatrix(true, true);
        r.rifle.scale.setScalar(0.85);
        s.worldToLocal(hand.getWorldPosition(r.rifle.position));
        r.rifle.quaternion.copy(s.getWorldQuaternion(pq).invert().multiply(r.upper.getWorldQuaternion(q)));
        r.rifle.translateZ(0.12);
        if (d.fp) { r.rifle.position.set(-0.2, 1.38, 0.45); r.rifle.quaternion.identity(); }
        r.flash.updateWorldMatrix(true, false);
        d.muzzle = r.flash.getWorldPosition(d.muzzle || V());
        r.rifle.visible = !(d.carry || d.drag || d.throwT > 0);
    } else { r.rifle.visible = true; d.muzzle = null; }
}

function kneel(r) {
    r.body.position.y -= 0.45;
    r.legs[0].rotation.x = -1.6; r.knees[0].rotation.x = 1.6; r.legs[1].rotation.x = 0; r.knees[1].rotation.x = 1.6;
}
const arm = (r, i, x, el, z = 0) => { r.arms[i].rotation.set(x, 0, z); r.elbows[i].rotation.x = el; };
const IDLE = ['niente', 'niente', 'niente', 'niente', 'guarda', 'ginocchio', 'arma', 'bere', 'elmetto'];
const COVER = ['lato', 'sopra', 'cieco', 'ginocchio', 'giu'];
const FIRE = ['mira', 'mira', 'ginocchio', 'chino'];

// varietà di azioni: ogni soldato ne sceglie una per qualche secondo
function actions(s, dt) {
    const d = s.userData, r = d.rig, t = d.anim.clock;
    if (d.downed || d.dead) { wounded(r, d, t); return; }
    r.upper.rotation.z += (d.anim.lean || 0) * 0.4; // tolgo lo spostamento di lato fisso
    if (d.moving || d.kneel || d.carry || d.drag || d.possessed || d.anim.prone > 0.3 || d.throwT > 0 || d.signal > 0 || d.hammer) { d.actT = 0; return; }
    const set = d.inCover && d.enemy ? COVER : d.enemy ? FIRE : IDLE;
    d.actT = (d.actT || 0) - dt;
    if (d.actT <= 0 || d.actSet !== set) {
        d.actSet = set; d.act = set[Math.floor(Math.random() * set.length)];
        d.actT = 1.5 + Math.random() * (set === IDLE ? 8 : 2);
    }
    const u = r.upper.rotation, h = r.head.rotation, w = Math.sin(t * 1.5);
    switch (d.act) {
        case 'mira': arm(r, 0, -1.2, -0.5); arm(r, 1, -1.45, -0.3, -0.35); break;
        case 'lato': u.z += (d.id % 2 ? -0.4 : 0.4); break;
        case 'sopra': u.x -= 0.25; r.body.position.y += 0.15; arm(r, 0, -1.3, -0.4); arm(r, 1, -1.5, -0.3, -0.35); break;
        case 'cieco': u.x += 0.4; h.x += 0.5; arm(r, 0, -2.6, -0.4); arm(r, 1, -2.5, -0.5); break;
        case 'giu': u.x += 0.65; h.x += 0.3; arm(r, 1, -2.4, -1.9); break;
        case 'chino': u.x += 0.35; r.knees.forEach(k => k.rotation.x += 0.5); r.legs.forEach(l => l.rotation.x -= 0.4); break;
        case 'ginocchio': kneel(r); u.x += 0.15; h.y = w * 0.5; break;
        case 'guarda': u.y = w * 0.5; h.y = w * 0.6; break;
        case 'arma': h.x += 0.45; arm(r, 0, -0.7, -1.4); arm(r, 1, -0.8, -1.5 + Math.sin(t * 6) * 0.2, -0.4); break;
        case 'bere': h.x -= 0.35; arm(r, 1, -1.3, -2.2, -0.2); break;
        case 'elmetto': h.x += 0.2; arm(r, 1, -2.2, -1.9, 0.2); break;
        case 'stira': u.x -= 0.2; h.x -= 0.2; arm(r, 1, -0.2, -0.2, 1.4); break;
        case 'indica': u.y = 0.25; arm(r, 1, -1.55, -0.05, 0.1); break;
        case 'osserva': kneel(r); h.x -= 0.15; arm(r, 1, -1.8, -1.8, -0.3); break;
    }
}

// i feriti strisciano verso la base, a tratti, finché non arriva il soccorso
export function crawl(game, s, dt) {
    const d = s.userData;
    d.crawl = false;
    if (!d.downed || d.dead || d.carried || d.ward || d.anim.fall < 1) return;
    if (d.rescuer && d.rescuer.position.distanceTo(s.position) < 3) return;
    const base = BASES[d.team], x = base.x - s.position.x, z = base.z - s.position.z, l = Math.hypot(x, z);
    if (l < 8 || (game.time + d.id) % 5 > 3) return; // si ferma a riprendere fiato
    if ((d.fallDir ?? -1) < 0) { d.fallDir = 1; s.rotation.y += Math.PI; }
    const turn = Math.atan2(x, z) - s.rotation.y;
    s.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt);
    const step = 0.35 * dt * (0.5 + Math.abs(Math.sin(d.anim.clock * 2)));
    const nx = s.position.x + Math.sin(s.rotation.y) * step, nz = s.position.z + Math.cos(s.rotation.y) * step;
    if (game.nav.walkAt(nx, nz)) { s.position.x = nx; s.position.z = nz; d.crawl = true; }
}

// pose dei feriti: strisciare, tenersi la ferita, chiedere aiuto
function wounded(r, d, t) {
    const set = (i, x, z, k) => { r.legs[i].rotation.set(x, 0, z); r.knees[i].rotation.x = k; };
    const i = d.id % 2, o = 1 - i;
    if (d.dead) { set(i, -0.35, 0.25, 0.8); set(o, 0, -0.1, 0.1); arm(r, i, -2.3, -0.9, 0.7); arm(r, o, -0.2, -0.3, -0.5); return; }
    if (d.crawl) { // gomito e ginocchio opposti, a fatica
        const w = Math.sin(t * 2);
        for (const n of [0, 1]) {
            const u = Math.max(0, n ? -w : w);
            arm(r, n, -2.1 - u * 0.8, -1.5 + u, (n ? 1 : -1) * 0.5);
            set(1 - n, -u * 0.2, (n ? -1 : 1) * u * 0.5, u * 1.2);
        }
        r.upper.rotation.y = w * 0.15; r.head.rotation.x = -0.6;
        return;
    }
    const slow = Math.sin(t * 0.35 + d.id), breath = Math.sin(t * 1.6);
    set(i, -0.8 - slow * 0.1, 0.1, 1.5 + slow * 0.15); set(o, -0.1, -0.15, 0.25);
    arm(r, o, -0.55 - breath * 0.04, -1.9, o ? -0.35 : 0.35); // mano sulla ferita
    if (Math.sin(t * 0.22 + d.id * 2) > 0.75) arm(r, i, -1.7, -0.5 + breath * 0.2); // chiede aiuto
    else arm(r, i, -0.15, -0.4, (i ? 1 : -1) * 0.8);
    r.upper.rotation.x = 0.1 + breath * 0.03; r.upper.rotation.y = slow * 0.2;
    r.head.rotation.set(0.25, slow * 0.7, 0);
}
