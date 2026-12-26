import { createNavigation } from './navigation.js';
import { trenchDist } from './world.js';
import * as THREE from 'three';
import { BASES } from './config.js';
import { heightAt } from './world.js';
import { damage } from './combat.js';

function makeTankNav(game) {
    const N = 520, src = game.world.blocked, blocked = new Uint8Array(N * N);
    for (let x = 0; x < N; x++) for (let z = 0; z < N; z++) {
        const i = x * N + z;
        
        if (src[i]) for (const k of [i, i - 1, i + 1, i - N, i + N]) if (k >= 0 && k < N * N) blocked[k] = 1;
    }
    for (const v of game.vehicles || []) {
        if (v.userData.hp > 0) continue;
        const cx = Math.floor(v.position.x + 260), cz = Math.floor(v.position.z + 260);
        for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++)
            if (x * x + z * z <= 36) blocked[(cx + x) * N + cz + z] = 1;
    }
    return createNavigation({ blocked });
}
export function createVehicles(game) {
    const list = game.vehicles = [];
    const paintMaterials = [];
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.25 });
    const box = (p, m, w, h, d, x, y, z) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o;
    };
    for (const team of ['blue', 'red']) for (const z of [-14, 14, 34]) {
        const g = new THREE.Group(), turret = new THREE.Group();
        const paint = mat(team === 'blue' ? 0x4f6340 : 0x7d5c42), dark = mat(0x252720);
        paintMaterials.push(paint);
        box(g, paint, 2.6, 0.8, 4.4, 0, 0.95, 0);
        for (const k of [-1, 1]) {
            box(g, dark, 0.6, 0.8, 4.8, k * 1.5, 0.5, 0);
            for (let i = -2; i <= 2; i++) {
                const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.66, 10), paint);
                w.rotation.z = Math.PI / 2; w.position.set(k * 1.52, 0.45, i * 0.95); g.add(w); box(w, dark, 0.5, 0.7, 0.1, 0, 0, 0); (g.wheels ??= []).push(w);
            }
        }
        box(turret, paint, 1.8, 0.7, 2, 0, 0, 0);
        g.barrel = box(turret, dark, 0.22, 0.22, 2.8, 0, 0.05, 2.2);
        box(g.barrel, dark, 0.36, 0.36, 0.35, 0, 0, 1.4);
        g.flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xffc050 }));
        g.flash.position.z = 2; g.flash.visible = false; g.barrel.add(g.flash);
        box(turret, dark, 0.04, 1.8, 0.04, -0.7, 1.2, -0.8);
        for (const k of [-1, 1]) box(g, paint, 0.75, 0.12, 5, k * 1.5, 0.98, 0);
        g.rotation.order = 'YXZ';
        const cv = document.createElement('canvas'); cv.width = cv.height = 128;
        const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 40; i++) { cx.fillStyle = i % 2 ? '#8d8a70' : '#c9b896'; cx.beginPath(); cx.ellipse(i * 53 % 128, i * 31 % 128, 8 + i % 12, 4 + i % 7, i, 0, 7); cx.fill(); }
        paint.map = new THREE.CanvasTexture(cv); paint.map.colorSpace = THREE.SRGBColorSpace;
        const cyl = (p, m, r, h, x, y, z, rx = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; p.add(o); return o; };
        box(g, paint, 2.6, 0.18, 1.3, 0, 1.15, 2.45).rotation.x = 0.55;
        cyl(turret, paint, 1.1, 0.25, 0, -0.4, 0);
        cyl(turret, paint, 0.42, 0.3, -0.45, 0.5, -0.35);
        cyl(turret, dark, 0.3, 0.55, 0, 0.02, 1.1, Math.PI / 2);
        for (const k of [-1, 1]) {
            cyl(g, dark, 0.14, 0.8, k * 0.8, 1.2, -2.4, Math.PI / 2);
            box(g, paint, 0.6, 0.35, 1.2, k * 1.45, 1.25, -1.4);
            box(g, new THREE.MeshBasicMaterial({ color: 0xffedb0 }), 0.22, 0.18, 0.08, k * 0.95, 1.15, 2.62);
            for (let i = 0; i < 14; i++) box(g, dark, 0.72, 0.1, 0.22, k * 1.52, 0.07, -2.3 + i * 0.355);
        }
        box(turret, dark, 0.7, 0.18, 0.7, 0.35, 0.45, -0.3);
        turret.position.y = 1.7; g.add(turret);
        g.position.set(BASES[team].x + (team === 'blue' ? 9 : -9), 0, z);
        g.rotation.y = team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
        g.userData = { team, turret, hp: 400, cd: 4, at: 5, think: 0, path: null };
        game.scene.add(g); list.push(g);
    }
    const metalPath = './assets/textures/rusty_metal_02/rusty_metal_02_';
    const configureMetal = texture => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(1, 1);
        texture.anisotropy = 8;
        return texture;
    };
    new THREE.TextureLoader().load(`${metalPath}diff_2k.jpg`, texture => {
        texture.colorSpace = THREE.SRGBColorSpace;
        for (const paint of paintMaterials) { paint.map = configureMetal(texture); paint.needsUpdate = true; }
    });
    new THREE.TextureLoader().load(`${metalPath}disp_2k.png`, texture => {
        for (const paint of paintMaterials) { paint.bumpMap = configureMetal(texture); paint.bumpScale = 0.025; paint.needsUpdate = true; }
    });
    new THREE.TextureLoader().load(`${metalPath}rough_2k.jpg`, texture => {
        for (const paint of paintMaterials) { paint.roughnessMap = configureMetal(texture); paint.needsUpdate = true; }
    });
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const hurt = (v, n) => {
        const d = v.userData;
        if (d.hp <= 0) return;
        d.hp -= n;
        if (d.hp > 0) return;
        v.traverse(o => { if (o.isMesh) o.material = mat(0x1b1a17); });
        d.turret.rotation.z = 0.2;
        game.tankNav = null;
        game.log(`Carro ${d.team === 'blue' ? 'alleato' : 'nemico'} distrutto!`, d.team === 'blue' ? 'bad' : 'good');
    };
    game.blast = (p, team) => list.forEach(v => { if (v.userData.team !== team && flat(v.position, p) < 4) hurt(v, 60); });

    return function update(dt) {
        for (const v of list) {
            const d = v.userData;
            v.position.y = heightAt(v.position.x, v.position.z);
            d.kick = Math.max(0, (d.kick || 0) - dt * 2.5);
            v.barrel.position.z = 2.2 - d.kick * 0.55;
            v.flash.visible = d.hp > 0 && d.kick > 0.75;
            const sy = Math.sin(v.rotation.y), cy = Math.cos(v.rotation.y);
            const at = (side, fwd) => {
                const x = v.position.x + cy * side + sy * fwd, z = v.position.z - sy * side + cy * fwd;
                return heightAt(x, z) + (trenchDist(x, z) < 1.1 ? 1.4 : 0);
            };
            const hf = at(0, 2.2), hb = at(0, -2.2), hr = at(1.5, 0), hl = at(-1.5, 0);
            v.position.y = (hf + hb + hr + hl) / 4;
            v.rotation.x = -Math.atan2(hf - hb, 4.4) - d.kick * 0.04 * Math.cos(d.turret.rotation.y);
            v.rotation.z = Math.atan2(hr - hl, 3);
            if (d.hp <= 0) {
                if (Math.random() < dt * 4) game.effects.puff(v.position.clone().setY(v.position.y + 2), 0x333333, 2, 1.8, 1);
                continue;
            }
            const foes = game.soldiers.filter(s => s.userData.team !== d.team && !s.userData.dead && !s.userData.downed);
            const target = [...list.filter(o => o.userData.team !== d.team && o.userData.hp > 0), ...foes]
                .find(o => flat(o.position, v.position) < 70);
            d.cd -= dt; d.at -= dt;
            // fanteria nemica vicina: razzo anticarro
            const rocket = d.at <= 0 && foes.find(s => s.userData.role === 'anticarro' && flat(s.position, v.position) < 30);
            if (rocket) {
                d.at = 5;
                game.effects.tracer(rocket.position.clone().setY(1.3), v.position.clone().setY(1.4), 0xffaa33);
                if (Math.random() < 0.7) hurt(v, 110);
            }
            if (target) {
                const a = Math.atan2(target.position.x - v.position.x, target.position.z - v.position.z) - v.rotation.y;
                const t = a - d.turret.rotation.y, diff = Math.atan2(Math.sin(t), Math.cos(t));
                d.turret.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.2);
                if (Math.abs(diff) < 0.1 && d.cd <= 0) {
                    d.cd = 4; d.kick = 1;
                    const p = target.position.clone().setY(0);
                    game.effects.tracer(v.position.clone().setY(1.8), p.clone().setY(1), 0xffe0a0);
                    game.effects.puff(p.clone().setY(heightAt(p.x, p.z)), 0x6d604a, 26, 1.3, 3);
                    if (target.userData.turret) hurt(target, 130);
                    else for (const s of foes) if (flat(s.position, p) < 3.5) damage(game, s, 90, null);
                }
                continue;
            }
            if (d.reverse > 0) {
                d.reverse -= dt;
                const bx = v.position.x - Math.sin(v.rotation.y) * dt * 2, bz = v.position.z - Math.cos(v.rotation.y) * dt * 2;
                v.position.x = bx; v.position.z = bz;
                v.rotation.y += dt * 0.5;
                continue;
            }
            if (game.time > 45 && (d.check = (d.check ?? 4) - dt) <= 0) {
                d.check = 4;
                if (d.last && flat(d.last, v.position) < 1.5) { d.reverse = 2.5; d.think = 0; game.tankNav = null; }
                d.last = { x: v.position.x, z: v.position.z };
            }
            if ((d.think -= dt) <= 0) {
                d.think = 5;
                const goal = BASES[d.team === 'blue' ? 'red' : 'blue'];
                // i carri avanzano dopo 40 s
                d.path = game.time > (d.go ??= 30 + list.indexOf(v) * 14) ? (game.tankNav ??= makeTankNav(game)).findPath(v.position, { x: goal.x, z: (d.lane ??= v.position.z * 2.2) }) : null;
            }
            const next = d.path?.[0];
            if (!next) continue;
            const dist = flat(next, v.position);
            if (dist < 1) { d.path.shift(); continue; }
            const t = Math.atan2(next.x - v.position.x, next.z - v.position.z) - v.rotation.y;
            const diff = Math.atan2(Math.sin(t), Math.cos(t));
            v.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt);
            if (Math.abs(diff) < 0.5) {
                for (const w of v.wheels) w.rotation.x += dt * 6;
                if (Math.random() < dt * 8) game.effects.puff(v.position.clone().setY(v.position.y + 0.2), 0x8a7a58, 1, 0.9, 2.5);
                const nx = v.position.x + Math.sin(v.rotation.y) * dt * 2.2, nz = v.position.z + Math.cos(v.rotation.y) * dt * 2.2;
                const slow = trenchDist(nx, nz) < 3.2 ? 0.5 : 1; // scavalca la trincea
                const tx = v.position.x + (nx - v.position.x) * slow, tz = v.position.z + (nz - v.position.z) * slow;
                const tank = list.some(o => o !== v && Math.hypot(o.position.x - tx, o.position.z - tz) < 10
                    && Math.hypot(o.position.x - tx, o.position.z - tz) < flat(o.position, v.position));
                const man = game.soldiers.some(s => {
                    if (s.userData.dead || s.userData.team !== d.team) return false;
                    const x = s.position.x - tx, z = s.position.z - tz, sn = Math.sin(v.rotation.y), cs = Math.cos(v.rotation.y);
                    const f = x * sn + z * cs;
                    return f > 0 && f < 3.5 && Math.abs(x * cs - z * sn) < 2;
                });
                if (!tank && !man) { v.position.x = tx; v.position.z = tz; }
                
            }
        }
    };
}
