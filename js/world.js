import * as THREE from 'three';
import { MAP_SIZE, HALF, BASES, BASE_RADIUS } from './config.js';

export const cellOf = v => Math.floor(v + HALF);
export const cellCenter = i => i - HALF + 0.5;
export const inMap = (cx, cz) => cx >= 0 && cz >= 0 && cx < MAP_SIZE && cz < MAP_SIZE;

const HALF_LAYOUT = [
    { type: 'box', x: -8,  z: 0,   w: 6, d: 0.8, h: 1.3, rot: 0,    kind: 'sand' },
    { type: 'box', x: -4,  z: -7,  w: 4, d: 1.0, h: 1.0, rot: 0.4,  kind: 'sand' },
    { type: 'box', x: -12, z: 9,   w: 5, d: 0.8, h: 1.1, rot: -0.2, kind: 'sand' },
    { type: 'box', x: -22, z: -22, w: 5, d: 0.8, h: 0.9, rot: 0.5,  kind: 'sand' },
    { type: 'box', x: -17, z: -13, w: 7, d: 6,   h: 3.6, rot: 0,    kind: 'house' },
    { type: 'box', x: -25, z: 7,   w: 4, d: 2,   h: 1.3, rot: 0.2,  kind: 'wreck' },
    { type: 'tree', x: -30, z: -5,  r: 1.1 },
    { type: 'tree', x: -14, z: 22,  r: 1.0 },
    { type: 'tree', x: -6,  z: -20, r: 1.2 },
    { type: 'tree', x: -28, z: 26,  r: 0.9 },
    { type: 'tree', x: -2,  z: 14,  r: 1.0 },
];
const LAYOUT = [...HALF_LAYOUT, ...HALF_LAYOUT.map(o => ({ ...o, x: -o.x, z: -o.z }))];
const BUSHES = [[-20, -10, 0.8], [-34, 14, 0.7], [-10, -28, 0.9], [-22, 27, 0.8], [-30, -22, 0.7]];

const std = (color, rough = 1) => new THREE.MeshStandardMaterial({ color, roughness: rough });
const SAND = [0xa58d62, 0xb09a6c, 0x97815a, 0x8c7a55].map(c => std(c));
const CONCRETE = std(0x8a8c80), ROOF = std(0x4f4d46), WINDOW = std(0x262a27);
const WRECK = std(0x4c5147), TYRE = std(0x1e201c), TRUNK = std(0x5a4a34), BUSH = std(0x3d5234);
const CROWNS = [0x3a5233, 0x46603b, 0x33472c].map(c =>
    new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true }));

function groundTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#6f7a52';
    g.fillRect(0, 0, 512, 512);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const tones = ['rgba(92,104,64,0.5)', 'rgba(120,112,78,0.4)', 'rgba(58,68,44,0.45)', 'rgba(150,134,94,0.25)'];
    for (let i = 0; i < 900; i++) {
        g.fillStyle = tones[i % tones.length];
        const r = 4 + rnd() * 26;
        g.beginPath();
        g.ellipse(rnd() * 512, rnd() * 512, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2);
        g.fill();
    }
    for (let i = 0; i < 4000; i++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(30,36,24,0.25)' : 'rgba(200,190,140,0.18)';
        g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 5);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

export function hasLOS(world, ax, az, ea, bx, bz, eb) {
    const dx = bx - ax, dz = bz - az;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / 0.4));
    for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const along = t * dist;
        if (along < 0.25 || dist - along < 0.25) continue;
        const cx = cellOf(ax + dx * t), cz = cellOf(az + dz * t);
        if (!inMap(cx, cz)) continue;
        if (world.height[cx * MAP_SIZE + cz] > ea + (eb - ea) * t) return false;
    }
    return true;
}

function rasterize(world, o) {
    const reach = o.type === 'tree' ? o.r + 1 : Math.hypot(o.w, o.d) / 2 + 1;
    const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0);
    for (let cx = cellOf(o.x - reach); cx <= cellOf(o.x + reach); cx++) {
        for (let cz = cellOf(o.z - reach); cz <= cellOf(o.z + reach); cz++) {
            if (!inMap(cx, cz)) continue;
            const i = cx * MAP_SIZE + cz;
            const dx = cellCenter(cx) - o.x, dz = cellCenter(cz) - o.z;
            if (o.type === 'tree') {
                const d = Math.hypot(dx, dz);
                if (d <= o.r + 0.45) world.blocked[i] = 1;
                if (d <= o.r) world.height[i] = Math.max(world.height[i], 3.0);
            } else {
                const lx = c * dx - s * dz, lz = s * dx + c * dz;
                const hw = o.w / 2, hd = o.d / 2;
                if (Math.abs(lx) <= hw + 0.5 && Math.abs(lz) <= hd + 0.5) world.blocked[i] = 1;
                if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) world.height[i] = Math.max(world.height[i], o.h);
            }
        }
    }
}

function addMesh(parent, geo, mat, x, y, z) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
}

function buildObstacle(scene, o) {
    const g = new THREE.Group();
    g.position.set(o.x, 0, o.z);
    g.rotation.y = o.rot || 0;
    scene.add(g);
    if (o.kind === 'sand') {
        const seg = 0.9, rows = Math.max(1, Math.round(o.h / 0.3));
        const count = Math.max(1, Math.round(o.w / seg));
        for (let r = 0; r < rows; r++) {
            const shift = (r % 2) * seg * 0.5;
            for (let k = 0; k < count; k++) {
                const x = -o.w / 2 + seg / 2 + k * seg + shift;
                if (x > o.w / 2 + 0.3) continue;
                addMesh(g, new THREE.BoxGeometry(seg * 0.94, 0.28, o.d), SAND[(k + r) % SAND.length], x, 0.14 + r * 0.3, 0);
            }
        }
    } else if (o.kind === 'house') {
        addMesh(g, new THREE.BoxGeometry(o.w, o.h, o.d), CONCRETE, 0, o.h / 2, 0);
        addMesh(g, new THREE.BoxGeometry(o.w + 0.3, 0.2, o.d + 0.3), ROOF, 0, o.h + 0.1, 0);
        for (const sz of [-1, 1]) for (const sx of [-1, 1])
            addMesh(g, new THREE.BoxGeometry(0.8, 0.9, 0.08), WINDOW, sx * o.w * 0.25, o.h * 0.5, sz * (o.d / 2 + 0.02));
    } else if (o.kind === 'wreck') {
        addMesh(g, new THREE.BoxGeometry(o.w, 0.6, o.d), WRECK, 0, 0.5, 0);
        addMesh(g, new THREE.BoxGeometry(o.w * 0.45, 0.6, o.d * 0.85), WRECK, -o.w * 0.12, 1.0, 0);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
            const wheel = addMesh(g, new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10), TYRE,
                sx * o.w * 0.36, 0.34, sz * (o.d / 2 + 0.05));
            wheel.rotation.x = Math.PI / 2;
        }
    }
}

function buildTree(scene, o) {
    const g = new THREE.Group();
    g.position.set(o.x, 0, o.z);
    scene.add(g);
    addMesh(g, new THREE.CylinderGeometry(0.12, 0.2, 1.8, 6), TRUNK, 0, 0.9, 0);
    const mat = CROWNS[Math.abs(Math.floor(o.x * 13 + o.z * 7)) % CROWNS.length];
    const crown = addMesh(g, new THREE.IcosahedronGeometry(o.r, 0), mat, 0, 2.2, 0);
    crown.scale.y = 0.9;
}

function buildBase(scene, team, base) {
    const color = team === 'blue' ? 0x4d6d8a : 0x8a4a3e;
    const g = new THREE.Group();
    g.position.set(base.x, 0, base.z);
    scene.add(g);
    addMesh(g, new THREE.CylinderGeometry(BASE_RADIUS, BASE_RADIUS + 0.2, 0.2, 40), std(0x6b6a5a), 0, 0.1, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(BASE_RADIUS, 0.08, 8, 60), new THREE.MeshBasicMaterial({ color }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.22;
    g.add(ring);
    addMesh(g, new THREE.CylinderGeometry(0.07, 0.07, 4, 8), std(0x3a3a34), 0, 2, 0);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9),
        new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide }));
    flag.position.set(0.8, 3.5, 0);
    g.add(flag);
}

export function buildWorld(scene) {
    const world = {
        blocked: new Uint8Array(MAP_SIZE * MAP_SIZE),
        height: new Float32Array(MAP_SIZE * MAP_SIZE),
    };

    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE),
        new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    world.ground = ground;

    const road = new THREE.Mesh(new THREE.PlaneGeometry(92, 4.5), std(0x7d7150));
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.02;
    road.receiveShadow = true;
    scene.add(road);

    buildBase(scene, 'blue', BASES.blue);
    buildBase(scene, 'red', BASES.red);

    for (const o of LAYOUT) {
        rasterize(world, o);
        if (o.type === 'tree') buildTree(scene, o);
        else buildObstacle(scene, o);
    }
    BUSHES.concat(BUSHES.map(([x, z, s]) => [-x, -z, s])).forEach(([x, z, s]) => {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), BUSH);
        b.position.set(x, s * 0.6, z);
        b.castShadow = b.receiveShadow = true;
        scene.add(b);
    });
    return world;
}
