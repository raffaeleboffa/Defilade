import * as THREE from 'three';
import { SOLDIER, MAP_SIZE } from './config.js';
import { cellOf } from './world.js';

const PALETTE = {
    blue: { uniform: 0x5d7349, pants: 0x46532f, gear: 0x3a4530, helmet: 0x3d4a33, skin: 0xc49a78 },
    red:  { uniform: 0x8d6a4a, pants: 0x5e4630, gear: 0x4c3423, helmet: 0x4a3b2b, skin: 0xa97a5c },
};

const GEO = {
    leg: new THREE.BoxGeometry(0.2, 0.84, 0.22),
    boot: new THREE.BoxGeometry(0.22, 0.12, 0.34),
    torso: new THREE.BoxGeometry(0.5, 0.6, 0.3),
    vest: new THREE.BoxGeometry(0.46, 0.42, 0.24),
    pack: new THREE.BoxGeometry(0.38, 0.44, 0.2),
    head: new THREE.SphereGeometry(0.16, 12, 10),
    helmet: new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    arm: new THREE.BoxGeometry(0.16, 0.6, 0.16),
    rifle: new THREE.BoxGeometry(0.1, 0.14, 1.0),
};

export function createSoldier(scene, team, id, x, z, facing) {
    const pal = PALETTE[team];
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const materials = [];
    const mat = (color, rough = 0.9) => {
        const m = new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
        materials.push(m);
        return m;
    };
    const part = (parent, geo, m, x = 0, y = 0, z = 0) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.owner = root;
        parent.add(mesh);
        return mesh;
    };

    const uniform = mat(pal.uniform), pants = mat(pal.pants), gear = mat(pal.gear);
    const helmetMat = mat(pal.helmet), skin = mat(pal.skin, 0.7), dark = mat(0x1d1e1a);

    const legs = [];
    for (const side of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(side * 0.13, 0.95, 0);
        body.add(hip);
        part(hip, GEO.leg, pants, 0, -0.42, 0);
        part(hip, GEO.boot, dark, 0, -0.9, 0.05);
        legs.push(hip);
    }

    const upper = new THREE.Group();
    upper.position.set(0, 0.95, 0);
    body.add(upper);
    part(upper, GEO.torso, uniform, 0, 0.3, 0);
    part(upper, GEO.vest, gear, 0, 0.32, 0.12);
    part(upper, GEO.pack, gear, 0, 0.34, -0.22);

    const head = new THREE.Group();
    head.position.set(0, 0.78, 0);
    upper.add(head);
    part(head, GEO.head, skin);
    part(head, GEO.helmet, helmetMat, 0, 0.04, 0);

    const arms = [];
    for (const side of [-1, 1]) {
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.31, 0.5, 0);
        upper.add(shoulder);
        part(shoulder, GEO.arm, uniform, 0, -0.28, 0);
        shoulder.rotation.x = -1.2;
        arms.push(shoulder);
    }
    const rifle = part(upper, GEO.rifle, dark, 0.08, 0.32, 0.5);

    root.position.set(x, 0, z);
    root.rotation.y = facing;
    root.userData = {
        kind: 'soldier', id, team,
        health: SOLDIER.maxHealth, dead: false, downed: false, downTimer: 0,
        rescuer: null, rescueTarget: null, rescueProgress: 0,
        path: null, goal: null, arrived: false, repathCd: 0, stuckTimer: 0, stuckCount: 0, fails: 0,
        moving: false, speed: SOLDIER.walkSpeed,
        order: null, enemy: null, lastSeen: -99, scanTimer: (id * 0.09) % 0.3,
        fireCd: 0, suppressed: 0, recoil: 0, hitFlash: 0,
        inCover: false, coverPoint: null, coverKey: undefined,
        selected: false,
        anim: { clock: id * 0.7, crouch: 0, prone: 0 },
        rig: { body, legs, upper, arms, rifle, materials },
    };
    scene.add(root);
    return root;
}

export function animateSoldier(s, dt) {
    const d = s.userData, r = d.rig, a = d.anim;
    const moving = d.moving && !d.downed && !d.dead ? 1 : 0;
    a.clock += dt * (moving ? 9 : 1.6);
    const swing = Math.sin(a.clock) * 0.7 * moving;
    a.crouch += ((d.inCover && !d.downed ? 1 : 0) - a.crouch) * Math.min(1, dt * 7);
    a.prone += ((d.downed || d.dead ? 1 : 0) - a.prone) * Math.min(1, dt * 4);

    const c = a.crouch;
    const hipY = 0.95 - c * 0.22;
    r.legs[0].position.y = hipY;
    r.legs[1].position.y = hipY;
    r.legs[0].rotation.x = swing + c * 0.8;
    r.legs[1].rotation.x = -swing + c * 0.8;
    r.upper.position.y = hipY + (moving ? Math.abs(Math.sin(a.clock)) * 0.04 : 0);
    r.upper.rotation.x = c * 0.35;
    for (const arm of r.arms) arm.rotation.x = -1.2 + c * 0.3 - d.recoil * 0.25;
    r.rifle.position.z = 0.5 - d.recoil * 0.12;
    d.recoil = Math.max(0, d.recoil - dt * 6);
    d.hitFlash = Math.max(0, d.hitFlash - dt * 3);
    for (const m of r.materials) m.emissive.setRGB(d.hitFlash * 0.5, 0, 0);

    r.body.rotation.x = -a.prone * Math.PI / 2;
    r.body.position.y = a.prone * 0.14;
}

export function reserveCover(game, s, p) {
    releaseCover(game, s);
    const key = cellOf(p.x) * MAP_SIZE + cellOf(p.z);
    game.reserved.set(key, s);
    s.userData.coverKey = key;
}

export function releaseCover(game, s) {
    const d = s.userData;
    if (d.coverKey !== undefined && game.reserved.get(d.coverKey) === s) game.reserved.delete(d.coverKey);
    d.coverKey = undefined;
}
