import * as THREE from 'three';
import { heightAt, trenchDist } from './world.js';
import { MAP_SIZE } from './config.js';

const N = 130;

export function createWar2(game) {
    // ---- nebbia visibile: scurisce tutto ciò che i tuoi non vedono ----
    const data = new Uint8Array(N * N);
    const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat);
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    const done = new WeakSet();
    function patch(m) {
        if (!m?.isMeshStandardMaterial || done.has(m)) return;
        done.add(m);
        m.onBeforeCompile = sh => {
            sh.uniforms.fogMap = { value: tex };
            sh.vertexShader = 'varying vec2 vW;\n' + sh.vertexShader.replace('#include <project_vertex>',
                `#include <project_vertex>
                vec4 wp = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                wp = instanceMatrix * wp;
                #endif
                vW = (modelMatrix * wp).xz;`);
            sh.fragmentShader = 'uniform sampler2D fogMap; varying vec2 vW;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
                `#include <dithering_fragment>
                float seen = texture2D(fogMap, vW / ${MAP_SIZE}.0 + 0.5).r;
                float grey = dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1));
                gl_FragColor.rgb = mix(vec3(grey) * 0.35, gl_FragColor.rgb, seen);`);
        };
        m.needsUpdate = true;
    }
    function fog() {
        game.scene.traverse(o => patch(o.material));
        const eyes = game.soldiers.filter(s => s.userData.team === 'blue' && !s.userData.dead && !s.userData.downed);
        const cell = MAP_SIZE / N;
        data.fill(0);
        for (const s of eyes) {
            const cx = (s.position.x + MAP_SIZE / 2) / cell, cz = (s.position.z + MAP_SIZE / 2) / cell, R = 65 / cell;
            for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(N - 1, cz + R); j++)
                for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(N - 1, cx + R); i++) {
                    const v = Math.min(255, Math.max(0, (R - Math.hypot(i - cx, j - cz)) * 130));
                    if (v > data[j * N + i]) data[j * N + i] = v;
                }
        }
        tex.needsUpdate = true;
    }

    // ---- corpo pieno e armi sagomate ----
    const steel = new THREE.MeshStandardMaterial({ color: 0x25272a, metalness: 0.6, roughness: 0.45 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b3a20, roughness: 0.7 });
    const ball = new THREE.SphereGeometry(1, 10, 8);
    const profile = (pts, depth) => {
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))),
            { depth, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
        return g.translate(0, 0, -depth / 2).rotateY(-Math.PI / 2); // asse X del profilo = avanti
    };
    const stock = profile([[-0.48, -0.12], [-0.46, 0.04], [-0.18, 0.05], [-0.12, -0.02], [-0.22, -0.05]], 0.05);
    const action = profile([[-0.18, -0.03], [-0.18, 0.07], [0.22, 0.07], [0.22, -0.03], [0.14, -0.03], [0.17, -0.2], [0.09, -0.22], [0.05, -0.03], [-0.07, -0.03], [-0.11, -0.14], [-0.17, -0.13], [-0.13, -0.03]], 0.055);
    const guard = profile([[0.22, -0.025], [0.22, 0.05], [0.46, 0.045], [0.46, -0.015]], 0.065);
    const barrel = new THREE.CylinderGeometry(0.018, 0.018, 1, 8).rotateX(Math.PI / 2);
    function dress(s) {
        const d = s.userData, r = d.rig;
        const uni = r.upper.children[0].material;
        const add = (to, geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
            const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.scale.set(sx, sy, sz);
            q.castShadow = true; q.userData.owner = s; to.add(q); return q;
        };
        add(r.upper, ball, uni, 0, 0.02, 0, 0.21, 0.15, 0.15);       // bacino
        add(r.upper, ball, uni, 0, 0.62, 0, 0.11, 0.09, 0.1);        // colletto
        for (const k of r.legs) add(k, ball, uni, 0, -0.02, 0, 0.11, 0.11, 0.11);
        for (const k of r.knees) add(k, ball, uni, 0, 0, 0, 0.085, 0.09, 0.085);
        for (const k of r.arms) add(k, ball, uni, 0, -0.01, 0, 0.1, 0.1, 0.1);
        for (const k of r.elbows) add(k, ball, uni, 0, 0, 0, 0.068, 0.07, 0.068);
        for (const c of [...r.rifle.children]) if (c !== r.flash) r.rifle.remove(c);
        add(r.rifle, stock, wood, 0, 0, 0);
        add(r.rifle, action, steel, 0, 0, 0);
        add(r.rifle, guard, d.role === 'mitragliere' ? steel : wood, 0, 0, 0);
        const long = d.role === 'cecchino' ? 0.62 : 0.36;
        add(r.rifle, barrel, steel, 0, 0.02, 0.45 + long / 2, 1, 1, long);
        add(r.rifle, barrel, steel, 0, 0.09, 0.4, 0.5, 2.5, 0.04);   // mirino
        if (d.role === 'cecchino') add(r.rifle, barrel, steel, 0, 0.12, 0, 2, 2, 0.28); // ottica
        if (d.role === 'mitragliere') add(r.rifle, barrel, steel, 0, -0.09, 0.02, 5, 5, 0.1); // tamburo
    }

    // ---- ultima posizione nota dei nemici ----
    const ringGeo = new THREE.RingGeometry(0.5, 0.7, 20).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff5a45, transparent: true, opacity: 0.6, depthWrite: false });
    const ghosts = new Map();
    let wait = 0;

    return {
        view(dt) {
            if ((wait -= dt) <= 0) { wait = 0.35; fog(); }
            for (const s of game.soldiers) {
                const d = s.userData, r = d.rig;
                if (!d.dressed) { d.dressed = true; dress(s); }
                // il busto resta agganciato al bacino
                r.upper.position.x = 0;
                r.upper.position.y = r.legs[0].position.y;

                if (d.team === 'red') {
                    let g = ghosts.get(s);
                    const lost = !d.dead && d.ghost && !s.children[0].layers.isEnabled(0);
                    if (lost && !g) { g = new THREE.Mesh(ringGeo, ringMat); game.scene.add(g); ghosts.set(s, g); }
                    if (g) {
                        g.visible = lost && performance.now() < (g.until ??= performance.now() + 8000);
                        if (lost) g.position.set(d.ghost.x, heightAt(d.ghost.x, d.ghost.z) + 0.15, d.ghost.z);
                        else g.until = undefined;
                    }
                }
                if (d.dead || d.downed || d.possessed) continue;

                // trincee: scavalcare il parapetto, scendere e risalire
                const x = s.position.x, z = s.position.z, td = trenchDist(x, z);
                if (d.moving && d.lastTd !== undefined && (d.lastTd - 1.1) * (td - 1.1) < 0 && !d.jump) d.vj = 3.6;
                d.lastTd = td;
                if (d.moving && td < 4.2 && td > 1.2) {
                    const fx = Math.sin(s.rotation.y), fz = Math.cos(s.rotation.y);
                    const slope = THREE.MathUtils.clamp(heightAt(x + fx, z + fz) - heightAt(x - fx, z - fz), -1, 1);
                    r.upper.rotation.x += slope * 0.4;           // in salita avanti, in discesa indietro
                    for (let i = 0; i < 2; i++) {
                        r.knees[i].rotation.x += Math.abs(slope) * 0.35;
                        r.arms[i].rotation.z += (i ? 1 : -1) * Math.abs(slope) * 0.5; // equilibrio
                    }
                }
            }
        },
    };
}
