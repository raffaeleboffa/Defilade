import { heightAt } from './world.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinnedModel } from 'three/addons/utils/SkeletonUtils.js';
import { SOLDIER, MAP_SIZE } from './config.js';
import { cellOf } from './world.js';

const caps = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);
const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 12);
function softBox() {
    const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        c.copy(v).clampScalar(-0.3, 0.3);
        v.sub(c).setLength(0.2).add(c);
        p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
}
function camo() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'); x.fillStyle = '#e8e8e8'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 90; i++) {
        x.fillStyle = ['#8f8f8f', '#c0b8a8', '#ffffff'][i % 3];
        x.beginPath(); x.ellipse((i * 53) % 128, (i * 89) % 128, 5 + i % 9, 3 + i % 5, i, 0, 7); x.fill();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function teamCamo(colors) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = colors[0]; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
        x.fillStyle = colors[1 + i % 3];
        x.beginPath(); x.ellipse((i * 97) % 256, (i * 57) % 256, 5 + i % 13, 3 + i % 7, i * 1.7, 0, 7); x.fill();
    }
    for (let i = 0; i < 9000; i++) { x.fillStyle = i % 2 ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.08)'; x.fillRect((i * 131) % 256, (i * 71 + i / 7) % 256, 1, 2); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const TEAM = { blue: teamCamo(['#5d6b43', '#39462c', '#837a54', '#252b1e']), red: teamCamo(['#8b7350', '#5d4230', '#ab9770', '#3b2c22']) };
const fabricPath = './assets/textures/book_pattern/';
const fabricBump = new THREE.TextureLoader().load(`${fabricPath}book_pattern_disp_2k.png`);
const fabricRoughness = new THREE.TextureLoader().load(`${fabricPath}book_pattern_rough_2k.jpg`);
for (const texture of [fabricBump, fabricRoughness]) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
const FACES = [0, 1, 2, 3].map(n => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 128);
    const oval = (px, py, rx, ry, color) => { x.fillStyle = color; x.beginPath(); x.ellipse(px, py, rx, ry, 0, 0, 7); x.fill(); };
    if (n % 2) oval(64, 86, 24, 17, 'rgba(60,40,30,.35)');
    for (const k of [-1, 1]) {
        oval(64 + k * 12, 60, 6, 3, '#f4eee6'); oval(64 + k * 12, 60, 2.6, 2.8, ['#3a2416', '#2d4a5c', '#3d4a28', '#1d120c'][n]);
        oval(64 + k * 12, 53, 8, 2, '#4a3222');
    }
    oval(64, 72, 5, 3, 'rgba(120,60,40,.45)'); oval(64, 83, 10, 2.5, '#8a4a40');
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
});
const CAMO = camo();
const G = { thigh: lathe([[0, -0.25], [0.07, -0.23], [0.085, -0.1], [0.118, 0.08], [0.11, 0.2], [0, 0.26]]),
    shin: lathe([[0, -0.25], [0.058, -0.22], [0.062, -0.12], [0.096, 0.07], [0.072, 0.19], [0, 0.23]]),
    arm: lathe([[0, -0.18], [0.05, -0.16], [0.064, 0], [0.092, 0.12], [0, 0.18]]),
    fore: lathe([[0, -0.17], [0.038, -0.15], [0.072, 0.07], [0, 0.16]]),
    torso: lathe([[0, -0.36], [0.18, -0.32], [0.165, -0.14], [0.22, 0.08], [0.255, 0.23], [0.13, 0.33], [0, 0.36]]).scale(1, 1, 0.72),
    head: new THREE.SphereGeometry(0.15, 16, 14).scale(0.88, 1.1, 0.98), box: softBox(),
    helmet: lathe([[0.19, -0.03], [0.202, -0.005], [0.18, 0.06], [0.125, 0.14], [0, 0.175]]), blood: new THREE.CircleGeometry(0.8, 18) };

let soldierTemplate = null;
let soldierClips = [];
const pendingSoldierModels = [];
new GLTFLoader().load('./assets/soldier.glb', gltf => {
    soldierTemplate = gltf.scene;
    soldierClips = gltf.animations || [];
    for (const attach of pendingSoldierModels.splice(0)) attach();
}, undefined, error => console.warn('Impossibile caricare assets/soldier.glb; uso il modello procedurale.', error));

function attachSoldierModel(root, modelBody, body, team) {
    if (!soldierTemplate) {
        pendingSoldierModels.push(() => attachSoldierModel(root, modelBody, body, team));
        return;
    }
    const model = cloneSkinnedModel(soldierTemplate);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const targetHeight = 2.05;
    model.scale.setScalar(targetHeight / Math.max(size.y, 0.001));
    model.updateMatrixWorld(true);
    bounds.setFromObject(model);
    model.position.set(-(bounds.min.x + bounds.max.x) / 2, -bounds.min.y, -(bounds.min.z + bounds.max.z) / 2);
    // The GLB faces -Z while the game rig and navigation use +Z as forward.
    model.rotation.y = Math.PI;
    const teamTint = team === 'blue' ? 0xe1e8d7 : 0xe9d2bd;
    const bones = new Map();
    const modelMaterials = [];
    model.traverse(object => {
        if (object.isBone) bones.set(object.name, object);
        if (!object.isMesh) return;
        object.castShadow = true;
        object.receiveShadow = true;
        object.userData.owner = root;
        const tintMaterial = material => {
            const copy = material.clone();
            copy.color.multiply(new THREE.Color(teamTint));
            modelMaterials.push(copy);
            return copy;
        };
        object.material = Array.isArray(object.material) ? object.material.map(tintMaterial) : tintMaterial(object.material);
    });
    modelBody.add(model);
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map(soldierClips.map(clip => [clip.name.toLowerCase(), mixer.clipAction(clip)]));
    modelBody.userData.mixer = mixer;
    modelBody.userData.actions = actions;
    modelBody.userData.bones = bones;
    modelBody.userData.restRotations = new Map([...bones].map(([name, bone]) => [name, bone.rotation.clone()]));
    modelBody.userData.modelMaterials = modelMaterials;
    modelBody.userData.activeAction = null;
    const idle = actions.get('idle');
    if (idle) { idle.play(); modelBody.userData.activeAction = idle; }
    const rig = root.userData.rig;
    const weaponSocket = bones.get('Spine1') || bones.get('Spine2');
    if (rig?.rifle && weaponSocket) {
        rig.rifle.scale.setScalar(0.36);
        weaponSocket.add(rig.rifle);
        rig.rifle.position.set(0, -0.09, -0.08);
        rig.rifle.rotation.set(0, Math.PI, 0);
        modelBody.userData.weaponSocket = weaponSocket;
    }
    modelBody.visible = true;
    body.visible = false;
}

export function createSoldier(scene, team, id, x, z, facing) {
    const [cu, cg] = team === 'blue' ? [0x586e45, 0x35402b] : [0x8d6345, 0x4a3022];
    const materials = [];
    const mat = color => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85 }); materials.push(m); return m; };
    const uni = mat(cu), gear = mat(cg), skin = mat([0xc09070, 0xa87455, 0xd6a988, 0x7a5038][id % 4]), dark = mat(0x1d1e1a);
    uni.map = TEAM[team]; uni.color.set(0xffffff);
    for (const cloth of [uni, gear]) {
        cloth.bumpMap = fabricBump;
        cloth.bumpScale = 0.012;
        cloth.roughnessMap = fabricRoughness;
        cloth.needsUpdate = true;
    }
    const face = mat(skin.color.getHex()); face.map = FACES[id % 4];
    const small = [];
    const root = new THREE.Group(), body = new THREE.Group(), modelBody = new THREE.Group();
    root.add(body, modelBody);
    modelBody.visible = false;
    const group = (p, x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
    const part = (p, geo, m, x, y, z, s) => {
        const o = new THREE.Mesh(geo, m);
        o.position.set(x, y, z);
        if (s) o.scale.set(...s);
        o.castShadow = true;
        o.userData.owner = root;
        p.add(o);
        return o;
    };
    const legs = [], knees = [], arms = [], elbows = [];
    for (const k of [-1, 1]) {
        const hip = group(body, k * 0.13, 0.95);
        part(hip, G.thigh, uni, 0, -0.22, 0);
        const knee = group(hip, 0, -0.45);
        part(knee, G.shin, uni, 0, -0.2, 0);
        part(knee, G.box, dark, 0, -0.44, 0.06, [0.18, 0.12, 0.32]);
        legs.push(hip); knees.push(knee);
    }
    const upper = group(body, 0, 0.95);
    part(upper, G.torso, uni, 0, 0.34, 0);
    part(upper, G.box, gear, 0, 0.34, 0.14, [0.42, 0.36, 0.18]);
    part(upper, G.box, gear, 0, 0.36, -0.25, [0.34, 0.42, 0.18]);
    const head = group(upper, 0, 0.8);
    part(head, G.head, face, 0, 0, 0);
    part(head, G.helmet, uni, 0, 0.035, -0.005);
    const bit = (p, m, x, y, z, s) => { const o = part(p, G.box, m, x, y, z, s); o.castShadow = false; small.push(o); };
    for (const k of [-1, 1]) {
        bit(head, skin, k * 0.138, -0.01, 0, [0.03, 0.07, 0.05]);
        bit(head, dark, k * 0.145, -0.04, 0.02, [0.015, 0.17, 0.025]);
        bit(upper, gear, k * 0.27, 0.6, 0, [0.17, 0.09, 0.22]);
        bit(upper, gear, k * 0.12, 0.2, 0.25, [0.13, 0.16, 0.09]);
    }
    bit(head, skin, 0, -0.035, 0.15, [0.04, 0.06, 0.05]);
    
    bit(upper, skin, 0, 0.66, 0, [0.12, 0.14, 0.12]);
    bit(upper, dark, 0, 0.03, 0, [0.46, 0.09, 0.34]);
    bit(upper, gear, 0, 0.62, -0.27, [0.4, 0.14, 0.16]);
    for (const k of knees) bit(k, dark, 0, -0.02, 0.09, [0.14, 0.14, 0.06]);
    for (const k of [-1, 1]) {
        const sh = group(upper, k * 0.3, 0.55);
        part(sh, G.arm, uni, 0, -0.15, 0);
        const el = group(sh, 0, -0.3);
        part(el, G.fore, uni, 0, -0.13, 0);
        part(el, G.box, skin, 0, -0.29, 0, [0.09, 0.1, 0.09]);
        arms.push(sh); elbows.push(el);
    }
    const rifle = group(upper, 0.08, 0.36, 0.42);
    part(rifle, G.box, dark, 0, 0, 0, [0.08, 0.12, 0.85]);
    part(rifle, G.box, dark, 0, -0.12, 0, [0.06, 0.2, 0.1]);
    part(rifle, G.box, gear, 0, -0.04, -0.52, [0.07, 0.17, 0.24]);
    part(rifle, G.box, dark, 0, 0.11, 0.02, [0.05, 0.07, 0.22]);
    bit(rifle, dark, 0, 0.02, 0.55, [0.035, 0.035, 0.3]);
    bit(head, gear, 0, 0.02, 0.02, [0.4, 0.035, 0.42]);
    const badge = new THREE.MeshBasicMaterial({ color: team === 'blue' ? 0x4da3ff : 0xff5a45 });
    for (const k of [-1, 1]) bit(upper, badge, k * 0.36, 0.5, 0, [0.02, 0.1, 0.12]);
    const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.13), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
    flash.position.z = 0.78; flash.scale.z = 2.2; flash.visible = false; rifle.add(flash);
    const role = id % 16 === 1 ? 'ufficiale' : ['assaltatore', 'geniere', 'assaltatore', 'mitragliere', 'cecchino', 'medico', 'anticarro', 'granatiere'][id % 8];
    const white = mat(0xeeeee4), red = mat(0xc22a20);
    if (role === 'medico') { bit(upper, white, -0.34, 0.42, 0, [0.04, 0.2, 0.2]); bit(head, white, 0, 0.21, 0, [0.14, 0.03, 0.14]); bit(head, red, 0, 0.23, 0, [0.12, 0.02, 0.04]); bit(head, red, 0, 0.23, 0, [0.04, 0.02, 0.12]); }
    if (role === 'cecchino') { bit(rifle, dark, 0, 0, 0.8, [0.04, 0.04, 0.6]); bit(head, uni, 0, 0.14, -0.08, [0.42, 0.14, 0.4]); }
    if (role === 'mitragliere') { bit(rifle, dark, 0, 0, 0.6, [0.1, 0.1, 0.45]); bit(rifle, gear, 0, -0.18, 0.1, [0.18, 0.2, 0.2]); }
    if (role === 'anticarro') part(rifle, G.box, gear, 0, 0.15, -0.12, [0.16, 0.16, 1.15]);
    if (role === 'granatiere') for (const k of [-1, 0, 1]) bit(upper, dark, k * 0.13, 0.08, 0.26, [0.09, 0.12, 0.09]);
    if (role === 'ufficiale') { bit(head, red, 0, 0.17, 0, [0.3, 0.08, 0.3]); for (const k of [-1, 1]) bit(upper, mat(0xd9b64a), k * 0.27, 0.66, 0, [0.12, 0.03, 0.12]); }
    if (role === 'geniere') { bit(upper, mat(0x8a6a3a), -0.18, 0.3, -0.4, [0.05, 0.65, 0.05]); bit(upper, dark, -0.18, 0.66, -0.4, [0.18, 0.16, 0.04]); }
    for (const k of [-1, 1]) {
        bit(upper, dark, k * 0.13, 0.42, 0.235, [0.05, 0.42, 0.025]);
        bit(upper, gear, k * 0.2, 0.06, 0.18, [0.13, 0.15, 0.1]);
        bit(upper, uni, k * 0.08, 0.66, 0.08, [0.09, 0.07, 0.05]);
    }
    for (const el of elbows) { bit(el, dark, 0, -0.29, 0.005, [0.1, 0.11, 0.1]); bit(el, dark, 0.045, -0.3, 0.04, [0.035, 0.07, 0.04]); }
    for (const kn of knees) { bit(kn, gear, 0, -0.51, 0.06, [0.2, 0.04, 0.34]); bit(kn, dark, 0, -0.36, 0, [0.15, 0.1, 0.16]); }
    bit(rifle, dark, 0, -0.2, 0.14, [0.05, 0.16, 0.09]); bit(rifle, gear, 0, -0.02, 0.28, [0.1, 0.09, 0.3]);
    bit(rifle, dark, 0, 0.17, 0.02, [0.06, 0.06, 0.18]);
    const blood = part(root, G.blood, new THREE.MeshBasicMaterial({ color: 0x4a0d0a, transparent: true, opacity: 0.75 }), 0, 0.05, 0);
    blood.rotation.x = -Math.PI / 2;
    blood.visible = false;

    root.scale.setScalar(1.17 + (id % 7) * 0.025);
    root.position.set(x, 0, z);
    root.rotation.y = facing;
    root.userData = { role, nades: role === 'granatiere' ? 6 : 1, kind: 'soldier', id, team, health: SOLDIER.maxHealth, dead: false, downed: false, downTimer: 0,
        rescuer: null, rescueTarget: null, rescueProgress: 0, path: null, goal: null, arrived: false, repathCd: 0,
        stuckTimer: 0, stuckCount: 0, fails: 0, moving: false, speed: SOLDIER.walkSpeed, order: null, enemy: null,
        lastSeen: -99, scanTimer: (id * 0.09) % 0.3, fireCd: 0, suppressed: 0, recoil: 0, hitFlash: 0, throwT: 0,
        inCover: false, coverPoint: null, coverKey: undefined, selected: false,
        anim: { clock: id, crouch: 0, prone: 0, fall: 0 },
        rig: { small, flash, body, modelBody, legs, knees, upper, head, arms, elbows, rifle, blood, materials } };
    attachSoldierModel(root, modelBody, body, team);
    scene.add(root);
    return root;
}

export function animateSoldier(s, dt) {
    const d = s.userData, r = d.rig, a = d.anim;
    const lying = d.downed || d.dead, moving = (d.moving || d.follow?.userData.moving) && !lying;
    const ease = (k, to, speed) => a[k] += (to - a[k]) * Math.min(1, dt * speed);
    ease('prone', !lying && !moving && !d.guard && ((d.enemy && !d.inCover && !d.possessed) || (d.suppressed > 0 && d.id % 3 === 0)) ? 1 : 0, 5);
    ease('crouch', !lying && !moving && (d.inCover ? d.fireCd > 0.18 : d.enemy) ? (1 - a.prone) * (d.inCover ? 1.3 : 1) : 0, 7);
    a.fall = lying ? Math.min(1, a.fall + dt * (0.5 + a.fall * 4)) : Math.max(0, a.fall - dt * 2);
    if (d.crouching && !lying) a.crouch = 1;
    a.clock += dt * (moving ? 8 : 2);
    d.throwT = Math.max(0, d.throwT - dt);
    const c = a.crouch, p = a.prone, f = a.fall, sw = moving ? Math.sin(a.clock) : 0, cw = moving ? Math.cos(a.clock) : 0;
    const hip = 0.95 - c * 0.42 + Math.abs(cw) * 0.05;
    for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        r.legs[i].position.y = hip;
        r.legs[i].rotation.set(-side * sw * 0.65 - (i ? 0 : c * 1.5), 0, side * (p * 0.22 + f * 0.25));
        r.knees[i].rotation.x = Math.max(0, side * cw) * 1.1 + c * (i ? 1.55 : 1.5) + (lying && i ? f * 0.9 : 0);
        r.arms[i].rotation.set(-0.7 - p * 2 + f * 0.6 - d.recoil * 0.15, 0, side * f * 1.2);
        r.elbows[i].rotation.x = -1.1 + p * 0.7 + f * 0.8;
    }
    if (d.throwT > 0) { r.arms[1].rotation.x = -3.6 + (0.6 - d.throwT) * 5; r.elbows[1].rotation.x = -0.4; }
    r.upper.position.y = hip + Math.sin(a.clock) * 0.008;
    const h = d.hitFlash * d.hitFlash;
    r.upper.rotation.x = c * 0.2 + (moving ? 0.18 : 0) - h * 0.7;
    r.upper.rotation.z = h * (d.id % 2 ? 0.45 : -0.45);
    const peek = !lying && d.inCover && d.enemy && d.fireCd <= 0.18 ? (d.id % 2 ? 1 : -1) : 0;
    a.lean = (a.lean || 0) + (peek - (a.lean || 0)) * Math.min(1, dt * 10);
    r.upper.position.x = a.lean * 0.28;
    r.upper.rotation.z -= a.lean * 0.4;
    r.head.rotation.set(-p * 1.2, 0, lying ? f * (d.id % 2 ? 0.6 : -0.6) : 0);
    r.rifle.rotation.x = -p * Math.PI / 2;
    if (!lying) {
        if (!moving && !d.enemy) r.head.rotation.y = Math.sin(a.clock * 0.35 + d.id) * 0.9;
        if (d.suppressed > 0) { r.head.rotation.x += 0.35; r.upper.rotation.x += 0.2; }
        if (d.fireCd > 1.4) { r.elbows[0].rotation.x = -1.9 + Math.sin(a.clock * 5) * 0.4; r.head.rotation.x += 0.35; }
        if (d.healing) { r.arms[0].rotation.x = r.arms[1].rotation.x = -0.35; r.upper.rotation.x += 0.45; r.head.rotation.x += 0.3; }
        const j = Math.min(1, d.jump || 0);
        for (let i = 0; i < 2; i++) { r.legs[i].rotation.x -= j * (i ? 0.5 : 1.1); r.knees[i].rotation.x += j * 1.3; }
    }
    if (!r.modelBody.visible) r.rifle.position.set(0.08 + f * 0.6, 0.36 + p * 0.55, 0.42 - p * 0.3 - d.recoil * 0.12);
    // caduta: avanti o indietro secondo il soldato
    const dir = d.fallDir ?? -1;
    r.body.rotation.set(p * Math.PI / 2 + dir * f * Math.PI / 2, 0, d.dead ? f * ((d.id % 5) - 2) * 0.12 : 0);
    r.body.position.set(0, p * 0.28 + f * 0.24, -p * 0.8);
    r.blood.visible = d.dead;
    r.flash.visible = !lying && d.recoil > 0.55;
    r.flash.rotation.z = Math.random() * 3;
    r.upper.scale.y = d.dead ? 1 : 1 + Math.sin(a.clock * 1.3 + d.id) * 0.012;
    r.rifle.rotation.z = !lying && d.fireCd > 1.4 ? 0.7 : 0;
    r.blood.scale.setScalar(Math.min(1, r.blood.scale.x + dt * 0.3));
    d.recoil = Math.max(0, d.recoil - dt * 6);
    d.hitFlash = Math.max(0, d.hitFlash - dt * 3);
    if (!lying && d.guard && !moving && !d.enemy) a.crouch = 0.8;
    if (!lying && d.kneel) {
        r.body.position.y -= 0.45;
        r.legs[0].rotation.x = -1.6; r.knees[0].rotation.x = 1.6; r.legs[1].rotation.x = 0; r.knees[1].rotation.x = 1.6;
        r.upper.rotation.x = 0.4;
        for (let i = 0; i < 2; i++) r.arms[i].rotation.x = -0.9 + Math.sin(a.clock * 4 + i * 3) * 0.25;
    }
    if (!lying && d.carry) {
        r.upper.rotation.x = 0.08;
        for (let i = 0; i < 2; i++) { r.arms[i].rotation.set(-0.25, 0, 0); r.elbows[i].rotation.x = -0.15; }
    }
    if (d.diveT > 0) { d.diveT -= dt; if (!lying) { const k = Math.sin((1 - d.diveT / 0.7) * Math.PI); r.body.rotation.x += k; r.body.position.y += k * 0.25; } }
    const sc = s.scale.x, sin = Math.sin(s.rotation.y), cos = Math.cos(s.rotation.y);
    const ground = heightAt(s.position.x, s.position.z);
    if (!lying && !d.kneel && !d.carried && c < 0.3 && p < 0.3) {
        const hs = [-1, 1].map((k, i) => {
            const lx = k * 0.13 * sc, lz = -Math.sin(r.legs[i].rotation.x) * 0.8 * sc;
            return heightAt(s.position.x + cos * lx + sin * lz, s.position.z - sin * lx + cos * lz) - ground;
        });
        const low = Math.max(-0.45, Math.min(...hs, 0));
        r.body.position.y += low / sc;
        for (let i = 0; i < 2; i++) {
            const bend = Math.acos(1 - Math.min(0.5, Math.max(0, hs[i] - low) / sc) / 0.9);
            r.legs[i].rotation.x -= bend; r.knees[i].rotation.x += bend * 2;
        }
    }
    if (lying) {
        const fd = d.fallDir ?? -1;
        const slope = Math.atan2(heightAt(s.position.x + sin * fd * 2, s.position.z + cos * fd * 2) - ground, 2);
        r.body.rotation.x += d.carried ? (d.bedPitch || 0) : -fd * slope * f;
    }
    if (!lying && d.hammer) r.arms[1].rotation.x = -1.3 - Math.abs(Math.sin(a.clock * 4)) * 1.2;
    if (!lying && d.signal > 0) { d.signal -= dt; r.arms[0].rotation.set(-2.7, 0, Math.sin(a.clock * 6) * 0.4); r.elbows[0].rotation.x = -0.3; }
    if (!lying && moving && !d.carry && (d.enemy || d.suppressed > 0)) a.crouch = 0.6;
    if (!lying && !moving && d.resting && !d.enemy && !d.kneel) {
        r.body.position.y -= 0.45;
        r.legs[0].rotation.x = -1.6; r.knees[0].rotation.x = 1.6; r.legs[1].rotation.x = 0; r.knees[1].rotation.x = 1.6;
        r.upper.rotation.x = 0.25; r.head.rotation.y = Math.sin(a.clock * 0.3 + d.id) * 0.7;
    }
    // spinta, volo e rimbalzo
    s.position.x += (d.kx || 0) * dt; s.position.z += (d.kz || 0) * dt;
    const drag = Math.exp(-6 * dt); d.kx = (d.kx || 0) * drag; d.kz = (d.kz || 0) * drag;
    if (d.air > 0 || d.vy > 0) { d.vy -= 14 * dt; d.air = Math.max(0, (d.air || 0) + d.vy * dt); if (!d.air) d.vy = 0; }
    a.hit = a.fall >= 1 ? (a.hit || 0) + dt : 0;
    const bounce = a.hit ? Math.abs(Math.sin(a.hit * 14)) * Math.exp(-a.hit * 6) : 0;
    r.body.position.y += (d.air || 0) + bounce * 0.2;
    if (r.modelBody.visible) {
        r.modelBody.position.copy(r.body.position);
        r.modelBody.rotation.copy(r.body.rotation);
        r.modelBody.position.y -= c * 0.22;
        const actions = r.modelBody.userData.actions;
        const desiredName = lying || p > 0.65 ? 'bind' : d.signal > 0 ? 'wave' : moving ? (d.sprint || d.speed > 4.5 ? 'run' : 'walk') : 'idle';
        const nextAction = actions?.get(desiredName) || actions?.get('idle');
        if (nextAction && nextAction !== r.modelBody.userData.activeAction) {
            const previous = r.modelBody.userData.activeAction;
            nextAction.reset().fadeIn(0.18).play();
            previous?.fadeOut(0.18);
            r.modelBody.userData.activeAction = nextAction;
        }
        if (nextAction) {
            const pace = Math.max(0.72, d.speed || 2.8);
            nextAction.timeScale = desiredName === 'run'
                ? THREE.MathUtils.clamp(pace / 4.8 * 1.22, 0.95, 1.55)
                : desiredName === 'walk' ? THREE.MathUtils.clamp(pace / 2.8, 0.78, 1.35) : 1;
        }
        // Start every frame from the GLB's rest pose before evaluating its clip.
        // This lets the gameplay poses layer on top without joints slowly drifting.
        for (const [name, rotation] of r.modelBody.userData.restRotations || []) {
            const joint = r.modelBody.userData.bones.get(name);
            if (joint) joint.rotation.copy(rotation);
        }
        r.modelBody.userData.mixer?.update(dt);

        // Layer combat and interaction poses over the authored GLB motion.
        const bones = r.modelBody.userData.bones;
        const bone = name => bones?.get(name);
        const turn = (name, x = 0, y = 0, z = 0) => {
            const joint = bone(name);
            if (joint) { joint.rotation.x += x; joint.rotation.y += y; joint.rotation.z += z; }
        };
        const waving = d.signal > 0;
        const throwing = d.throwT > 0;
        const crouch = Math.max(c, d.crouching ? 1 : 0, d.guard ? 0.75 : 0);
        if (!waving) {
            // Mixamo arm bones point out from the shoulders; mirrored Z bends bring both hands to the rifle.
            turn('RightArm', 0, 0, -0.72);
            turn('RightForeArm', 0, 0, -0.95);
            turn('LeftArm', 0, 0, 0.72);
            turn('LeftForeArm', 0, 0, 0.95);
        }
        if (!lying && p < 0.65) {
            turn('LeftUpLeg', -0.48 * crouch);
            turn('RightUpLeg', -0.48 * crouch);
            turn('LeftLeg', 0.92 * crouch);
            turn('RightLeg', 0.92 * crouch);
            turn('Spine', 0.12 * crouch);
        }
        if (d.kneel && !lying) {
            turn('LeftUpLeg', -0.46);
            turn('LeftLeg', 1.08);
            turn('RightUpLeg', -0.12);
            turn('RightLeg', 0.18);
        }
        if (throwing) {
            const windup = THREE.MathUtils.clamp(d.throwT / 0.6, 0, 1);
            turn('RightArm', 0, 0, -1.15 - windup * 0.32);
            turn('RightForeArm', 0, 0, -1.05 - windup * 0.24);
        }
        if (d.healing) { turn('LeftArm', 0, 0, 0.25); turn('LeftForeArm', 0, 0, 0.55); turn('Spine', 0.22); }
        if (d.fireCd > 1.4 && !waving) {
            turn('LeftForeArm', 0, 0, 0.28 + Math.sin(a.clock * 5) * 0.12);
            turn('Head', 0.2);
        }
        if (d.carry) { turn('LeftArm', 0, 0, 0.12); turn('RightArm', 0, 0, -0.12); }
        if (d.hammer) {
            turn('RightArm', 0, 0, -0.35 - Math.abs(Math.sin(a.clock * 4)) * 0.7);
            turn('RightForeArm', 0, 0, -0.6);
        }
        if (d.suppressed > 0) turn('Spine2', 0.1, 0, d.id % 2 ? 0.08 : -0.08);
        if (d.enemy || d.inCover) turn('Spine2', -0.08 - d.recoil * 0.08);
        if (d.jump > 0.05) {
            const jump = Math.min(1, d.jump * 0.45);
            turn('LeftUpLeg', -0.38 * jump); turn('RightUpLeg', -0.38 * jump);
            turn('LeftLeg', 0.62 * jump); turn('RightLeg', 0.62 * jump);
            turn('LeftArm', 0, 0, 0.2 * jump); turn('RightArm', 0, 0, -0.2 * jump);
        }
        if (!moving && !d.enemy && !d.hy) turn('Head', 0, Math.sin(a.clock * 0.35 + d.id) * 0.2);
        if (d.hy) turn('Head', 0, d.hy);
        if (d.recoil > 0) turn('RightForeArm', d.recoil * 0.16);
        if (d.resting && !d.enemy && !d.kneel) {
            turn('LeftUpLeg', -0.8); turn('LeftLeg', 1.3);
            turn('Spine', 0.16); turn('Head', 0, Math.sin(a.clock * 0.3 + d.id) * 0.7);
        }
        for (const material of r.modelBody.userData.modelMaterials || []) {
            material.emissive.setRGB(d.hitFlash * 0.25, 0, 0);
        }
        const weaponSocket = r.modelBody.userData.weaponSocket;
        if (weaponSocket && !lying && r.rifle.parent === weaponSocket) {
            r.rifle.position.set(0, d.carry ? -0.14 : -0.09, d.carry ? -0.04 : -0.08 + d.recoil * 0.02);
            r.rifle.rotation.set(d.carry ? -0.28 : d.recoil * 0.14, Math.PI, !moving && d.fireCd > 1.4 ? 0.05 : 0);
        }
    }
    if (d.air > 0) for (let i = 0; i < 2; i++) { r.arms[i].rotation.x += Math.sin(a.clock * 9 + i * 3); r.legs[i].rotation.x += Math.cos(a.clock * 9 + i * 3) * 0.6; }
    // il fucile cade a terra
    if (lying) {
        if (r.rifle.parent !== s) s.attach(r.rifle);
        r.rifle.position.set(0.55 + f * 0.2, 0.08 + (1 - f), 0.35);
        r.rifle.rotation.set(0, 0.5 + (d.id % 5) * 0.5, Math.PI / 2);
    } else {
        const weaponHome = r.modelBody.visible ? r.modelBody.userData.weaponSocket : r.upper;
        if (weaponHome && r.rifle.parent !== weaponHome) weaponHome.attach(r.rifle);
        if (r.modelBody.visible && weaponHome) {
            r.rifle.position.set(0, d.carry ? -0.14 : -0.09, d.carry ? -0.04 : -0.08 + d.recoil * 0.02);
            r.rifle.rotation.set(d.carry ? -0.28 : d.recoil * 0.14, Math.PI, 0);
        } else if (d.carry) {
            r.rifle.position.set(0.1, 0.35, -0.42); r.rifle.rotation.set(-1.2, 0, 0.5);
        }
    }
    for (const m of r.materials) m.emissive.setRGB(d.hitFlash * 0.5, 0, 0);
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
