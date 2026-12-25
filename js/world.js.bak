import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { MAP_SIZE, HALF, BASES, BASE_RADIUS } from './config.js';

export const cellOf = v => Math.floor(v + HALF);
export const cellCenter = i => i - HALF + 0.5;
export const inMap = (x, z) => x >= 0 && z >= 0 && x < MAP_SIZE && z < MAP_SIZE;

const HILLS = [[-50,-55,9,22],[-35,45,6,18],[0,0,5,20],[10,-70,10,25],[40,50,8,22],[60,-30,6,16],[-5,75,7,20]];
const TRENCHES = [[-62,-55,-62,55],[-24,-75,-12,-12],[-12,12,-24,75],[26,-70,36,-8],[36,8,26,70],[66,-60,66,60],[82,-35,82,35],[-102,-70,-94,55],[108,-75,98,60],[-48,55,-36,140],[42,-140,56,-55]].flatMap(([ax, az, bx, bz]) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 9));
    const pt = i => {
        const k = i === 0 || i === n ? 0 : (i % 2 ? 1.5 : -1.5);
        return [ax + (bx - ax) * i / n - (bz - az) / len * k, az + (bz - az) * i / n + (bx - ax) / len * k];
    };
    return Array.from({ length: n }, (_, i) => [...pt(i), ...pt(i + 1)]);
});

const CRATERS = Array.from({ length: 80 }, (_, i) =>
    [Math.sin(i * 91.7) * 108, Math.sin(i * 47.3 + 1) * 135, 2 + (i % 5) * 0.8]);
function craterAt(x, z) {
    let depth = 0;
    for (const [cx, cz, r] of CRATERS) {
        const q = ((x - cx) ** 2 + (z - cz) ** 2) / (r * r);
        if (q < 1) depth = Math.max(depth, (1 - q) * r * 0.28);
    }
    return depth;
}

export function trenchDist(x, z) {
    let best = 99;
    for (const [ax, az, bx, bz] of TRENCHES) {
        const dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
}

export function heightAt(x, z) {
    const hole = craterAt(x, z);
    let h = Math.sin(x * 0.07) * Math.cos(z * 0.09) * 0.8;
    for (const [hx, hz, top, r] of HILLS) h += top * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r));
    for (const b of Object.values(BASES)) h *= Math.max(0, Math.min(1, (Math.hypot(x - b.x, z - b.z) - 12) / 14));
    const td = trenchDist(x, z), ramp = v => Math.max(0, Math.min(1, v));
    // parete fino al gradino di tiro (-1.1), poi fondo (-1.5)
    return h - hole - 1.1 * ramp(3.2 - td) - 0.4 * ramp((1.2 - td) / 0.4);
}

export function hasLOS(world, ax, az, ea, bx, bz, eb) {
    const dx = bx - ax, dz = bz - az, dist = Math.hypot(dx, dz);
    const ya = heightAt(ax, az) + ea, yb = heightAt(bx, bz) + eb;
    for (let along = 0.6; along < dist - 0.6; along += 0.5) {
        const t = along / dist, cx = cellOf(ax + dx * t), cz = cellOf(az + dz * t);
        if (inMap(cx, cz) && world.height[cx * MAP_SIZE + cz] > ya + (yb - ya) * t) return false;
    }
    return true;
}

const TEXTURE_TARGETS = { concrete: [], rock: [], wood: [], fabric: [] };
const mat = (color, surface) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true });
    if (surface) TEXTURE_TARGETS[surface].push(material);
    return material;
};
const M = { sand: mat(0xab946a, 'fabric'), wall: mat(0x8d8e82, 'concrete'), roof: mat(0x5a4038, 'concrete'), rock: mat(0x6f716b, 'rock'),
    wood: mat(0x58462f, 'wood'), leaf: mat(0x34502f), tent: mat(0x6c7750, 'fabric'), white: mat(0xe8e6da), red: mat(0xa83a30) };

export function addBox(world, scene, x, z, w, d, h, m, solid = true) {
    const y = heightAt(x, z);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M[m]);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    if (!solid) return mesh;
    for (let cx = cellOf(x - w / 2); cx <= cellOf(x + w / 2); cx++)
        for (let cz = cellOf(z - d / 2); cz <= cellOf(z + d / 2); cz++) {
            if (!inMap(cx, cz)) continue;
            const i = cx * MAP_SIZE + cz;
            world.blocked[i] = h <= 1.3 && world.blocked[i] !== 1 ? 2 : 1;
            if (w * d >= 1) world.height[i] = Math.max(world.height[i], y + h);
        }
    return mesh;
}

function house(world, scene, x, z, n) {
    const y = heightAt(x, z);
    addBox(world, scene, x, z, 7, 6, 3.5, 'wall').material = mat([0xc9b99a, 0xb9a58c, 0xa9aca0, 0xbf8f70][(n / 14) % 4 | 0], 'concrete');
    const add = (geo, color, px, py, pz, surface) => { const m = new THREE.Mesh(geo, mat(color, surface)); m.position.set(x + px, y + py, z + pz); m.castShadow = true; scene.add(m); return m; };
    const box = (w, h, d, color, px, py, pz, surface) => add(new THREE.BoxGeometry(w, h, d), color, px, py, pz, surface);
    const gable = new THREE.Shape([new THREE.Vector2(-3.5, 0), new THREE.Vector2(3.5, 0), new THREE.Vector2(0, 2)]);
    add(new THREE.ExtrudeGeometry(gable, { depth: 6, bevelEnabled: false }), 0xb3a183, 0, 3.5, -3, 'concrete');
    const tilt = Math.atan2(2, 3.5);
    for (const k of [-1, 1]) {
        box(4.5, 0.18, 6.7, 0x8c4433, k * 1.85, 4.55, 0).rotation.z = -k * tilt;
        for (const px of [-2.2, 2.2]) {
            box(1.2, 1.15, 0.08, 0xe4dcc6, px, 2.1, k * 3.02);
            box(0.95, 0.9, 0.1, 0x222a30, px, 2.1, k * 3.04);
            box(0.06, 0.9, 0.12, 0xe4dcc6, px, 2.1, k * 3.05);
            box(0.35, 1.15, 0.1, 0x4f5f46, px + 0.82, 2.1, k * 3.05);
        }
    }
    box(1.2, 2.1, 0.1, 0x503822, 0, 1.05, 3.04, 'wood');
    box(7.2, 0.4, 6.2, 0x716b60, 0, 0.2, 0);
    box(0.6, 1.8, 0.6, 0x86503e, 2, 5, -1.5);
}

export function buildWorld(scene) {
    const world = { blocked: new Uint8Array(MAP_SIZE ** 2), height: new Float32Array(MAP_SIZE ** 2) };
    for (let x = 0; x < MAP_SIZE; x++)
        for (let z = 0; z < MAP_SIZE; z++) world.height[x * MAP_SIZE + z] = heightAt(cellCenter(x), cellCenter(z));

    const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, MAP_SIZE, MAP_SIZE).rotateX(-Math.PI / 2);
    const p = geo.attributes.position, colors = [], c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), h = heightAt(x, z);
        p.setY(i, h);
        c.set(craterAt(x, z) > 0.15 ? 0x4b3d2c : Math.sin(x * 0.13) * Math.sin(z * 0.11) > 0.45 ? 0x6f5d40 : trenchDist(x, z) < 3.8 ? 0x6b5638 : Math.abs(z) < 3 ? 0x8a7a55 : h > 5 ? 0x8b8a68 : 0x63754a);
        c.multiplyScalar(0.92 + Math.abs(Math.sin(x * 12.9 + z * 78.2)) * 0.16);
        colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const groundMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    world.ground = new THREE.Mesh(geo, groundMaterial);
    world.ground.receiveShadow = true;
    scene.add(world.ground);

    let seed = 1 + Math.floor(Math.random() * 1e6);
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1400; i++) {
        const x = rnd() * 388 - 194, z = rnd() * 388 - 194;
        if (Math.abs(z) < 5 || trenchDist(x, z) < 4 || Object.values(BASES).some(b => Math.hypot(x - b.x, z - b.z) < 18)) continue;
        if (i % 14 === 0) house(world, scene, x, z, i);
        else if (i % 6 === 0) addBox(world, scene, x, z, 2 + rnd() * 2, 2, 1 + rnd(), 'rock');
        else if (i % 9 === 0) addBox(world, scene, x, z, 1, 5, 1.1, 'sand');
        else {
            addBox(world, scene, x, z, 0.5, 0.5, 2.4, 'wood');
            const crown = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.2, 7), M.leaf);
            crown.position.set(x, heightAt(x, z) + 3.4, z);
            crown.castShadow = true;
            scene.add(crown);
            const top = crown.clone();
            top.position.y += 1.5;
            top.scale.setScalar(0.7);
            scene.add(top);
        }
    }
    const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.18, 0.55, 4), mat(0xffffff), 22000);
    const o = new THREE.Object3D();
    for (let i = 0; i < 22000; i++) {
        const x = rnd() * 394 - 197, z = rnd() * 394 - 197, flower = i % 30 === 0;
        o.position.set(x, heightAt(x, z) + 0.2, z);
        o.scale.setScalar(Math.abs(z) < 4 ? 0.01 : 0.5 + rnd());
        o.updateMatrix();
        grass.setMatrixAt(i, o.matrix);
        grass.setColorAt(i, c.set(flower ? 0xd8c66a : i % 2 ? 0x667d43 : 0x7f8c4c));
    }
    scene.add(grass);
    const coil = new THREE.TorusGeometry(0.45, 0.025, 4, 10);
    const steel = mat(0x3b3a36);
    for (let i = 0; i < 45; i++) {
        const x = rnd() * 200 - 100, z = rnd() * 260 - 130;
        const b = addBox(world, scene, x, z, 0.6, 6, 0.9, 'wood');
        b.visible = false;
        for (let k = 0; k < 14; k++) {
            const w = new THREE.Mesh(coil, steel);
            w.position.set(x, heightAt(x, z - 3 + k * 0.45) + 0.45, z - 3 + k * 0.45);
            scene.add(w);
        }
    }
    for (let i = 0; i < 28; i++) {
        const x = rnd() * 180 - 90, z = rnd() * 240 - 120;
        for (let k = 0; k < 5; k++) addBox(world, scene, x, z + k * 1.2, 0.8, 1.2, 0.7 + rnd() * 2, 'wall');
        addBox(world, scene, x + 3, z, 5, 0.8, 1.2, 'wall');
    }
    const debris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.22), mat(0x77736a, 'rock'), 3500);
    for (let i = 0; i < 3500; i++) {
        const x = rnd() * 294 - 147, z = rnd() * 294 - 147;
        o.position.set(x, heightAt(x, z) + 0.05, z);
        o.rotation.set(rnd() * 3, rnd() * 3, 0);
        o.scale.set(0.3 + rnd(), 0.2 + rnd() * 0.6, 0.3 + rnd());
        o.updateMatrix();
        debris.setMatrixAt(i, o.matrix);
    }
    debris.receiveShadow = true;
    scene.add(debris);
    for (const [team, b] of Object.entries(BASES)) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(BASE_RADIUS, 0.15, 8, 48),
            new THREE.MeshBasicMaterial({ color: team === 'blue' ? 0x5d9ad0 : 0xd0604a }));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(b.x, 0.15, b.z);
        scene.add(ring);
    }
    const bags = [], planks = [];
    for (const [ax, az, bx, bz] of TRENCHES) {
        const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, ang = Math.atan2(ux, uz);
        for (let t = 0, n = 0; t <= len; t += 0.75, n++) {
            const cx = ax + ux * t, cz = az + uz * t, floor = heightAt(cx, cz);
            planks.push([cx, floor + 0.06, cz, ang, 1.5, 0.08, 0.55]);
            for (const k of [-1, 1]) {
                const at = o => [cx - uz * o * k, cz + ux * o * k];
                const [px, pz] = at(1.8);
                if (trenchDist(px, pz) > 1.6) {
                    const [wx, wz] = at(2.5);
                    if (trenchDist(wx, wz) > 2.1) planks.push([wx, floor + 0.95, wz, ang, 0.1, 1.1, 0.72]);
                }
                for (let row = 0; row < 2; row++) {
                    const [sx, sz] = at(4.0 + row * 0.08);
                    if (trenchDist(sx, sz) > 3.8 && (row === 0 || n % 2)) bags.push([sx, heightAt(sx, sz) + 0.12 + row * 0.22, sz, ang, 0.5, 0.26, 0.74]);
                }
            }
        }
    }
    for (const [items, geo, color, surface] of [[bags, new THREE.DodecahedronGeometry(0.6), 0xa8946a, 'fabric'], [planks, new THREE.BoxGeometry(1, 1, 1), 0x604a30, 'wood']]) {
        const im = new THREE.InstancedMesh(geo, mat(color, surface), items.length);
        items.forEach(([x, y, z, a, sx, sy, sz], i) => {
            o.position.set(x, y, z); o.rotation.set(0, a, 0); o.scale.set(sx, sy, sz); o.updateMatrix();
            im.setMatrixAt(i, o.matrix);
        });
        im.castShadow = im.receiveShadow = true;
        scene.add(im);
    }
    for (let i = 0; i < 320; i++) {
        const x = rnd() * 340 - 170, z = rnd() * 340 - 170;
        if (Math.abs(z) < 5 || trenchDist(x, z) < 4 || Object.values(BASES).some(b => Math.hypot(x - b.x, z - b.z) < 18)) continue;
        const wide = i % 2;
        addBox(world, scene, x, z, wide ? 2.4 : 0.9, wide ? 0.9 : 2.4, 1.1, i % 3 ? 'rock' : 'sand');
    }
    const nc = document.createElement('canvas'); nc.width = nc.height = 256;
    const nx = nc.getContext('2d'); nx.fillStyle = '#e4e4e4'; nx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) { nx.fillStyle = ['#bdbdbd', '#ffffff', '#cfc8b4'][i % 3]; nx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 3, 1 + rnd() * 3); }
    const noise = new THREE.CanvasTexture(nc);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.repeat.set(50, 50); noise.colorSpace = THREE.SRGBColorSpace; noise.anisotropy = 8;
    world.ground.material.map = noise;

    // Farm Soil (Poly Haven, CC0): keep the terrain's vertex colors for grass,
    // trenches and roads, then add scanned soil detail and subtle surface relief.
    const soilPath = './assets/textures/farm_soil/';
    const configureSoilTexture = texture => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(130, 130);
        texture.anisotropy = 8;
        texture.needsUpdate = true;
        return texture;
    };
    new THREE.TextureLoader().load(`${soilPath}farm_soil_diff_2k.jpg`, texture => {
        texture.colorSpace = THREE.SRGBColorSpace;
        groundMaterial.map = configureSoilTexture(texture);
        groundMaterial.needsUpdate = true;
    });
    const exrLoader = new EXRLoader();
    exrLoader.load(`${soilPath}farm_soil_nor_gl_2k.exr`, texture => {
        groundMaterial.normalMap = configureSoilTexture(texture);
        groundMaterial.normalScale.set(0.35, 0.35);
        groundMaterial.needsUpdate = true;
    });
    exrLoader.load(`${soilPath}farm_soil_rough_2k.exr`, texture => {
        groundMaterial.roughnessMap = configureSoilTexture(texture);
        groundMaterial.needsUpdate = true;
    });

    const loadSurface = (surface, slug, roughExt, repeat = 1) => {
        const targets = TEXTURE_TARGETS[surface];
        const configure = texture => {
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.repeat.set(repeat, repeat);
            texture.anisotropy = 8;
            return texture;
        };
        new THREE.TextureLoader().load(`./assets/textures/${slug}/${slug}_diff_2k.jpg`, texture => {
            texture.colorSpace = THREE.SRGBColorSpace;
            for (const material of targets) { material.map = configure(texture); material.needsUpdate = true; }
        });
        exrLoader.load(`./assets/textures/${slug}/${slug}_nor_gl_2k.exr`, texture => {
            for (const material of targets) {
                material.normalMap = configure(texture);
                material.normalScale.set(surface === 'fabric' ? 0.22 : 0.45, surface === 'fabric' ? 0.22 : 0.45);
                material.needsUpdate = true;
            }
        });
        const roughPath = `./assets/textures/${slug}/${slug}_rough_2k.${roughExt}`;
        const setRoughness = texture => {
            for (const material of targets) { material.roughnessMap = configure(texture); material.needsUpdate = true; }
        };
        if (roughExt === 'exr') exrLoader.load(roughPath, setRoughness);
        else new THREE.TextureLoader().load(roughPath, setRoughness);
    };
    loadSurface('concrete', 'concrete_floor_01', 'jpg');
    loadSurface('rock', 'rock_01', 'jpg');
    loadSurface('wood', 'wood_planks', 'exr', 2);

    // Book Pattern is a layered olive fabric; its first color layer works for
    // cloth props, while the normal/roughness maps add weave detail to uniforms.
    new THREE.TextureLoader().load('./assets/textures/book_pattern/book_pattern_col1_2k.png', texture => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        for (const material of TEXTURE_TARGETS.fabric) { material.map = texture; material.needsUpdate = true; }
    });
    exrLoader.load('./assets/textures/book_pattern/book_pattern_nor_gl_2k.exr', texture => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        for (const material of TEXTURE_TARGETS.fabric) { material.normalMap = texture; material.normalScale.set(0.22, 0.22); material.needsUpdate = true; }
    });
    new THREE.TextureLoader().load('./assets/textures/book_pattern/book_pattern_rough_2k.jpg', texture => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        for (const material of TEXTURE_TARGETS.fabric) { material.roughnessMap = texture; material.needsUpdate = true; }
    });
    return world;
}
