import * as THREE from 'three';

const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
const G = {
    thigh: cap(0.1, 0.3), shin: cap(0.075, 0.32), arm: cap(0.078, 0.2), fore: cap(0.06, 0.2), neck: cap(0.06, 0.08),
    chest: cap(0.19, 0.24), hips: cap(0.15, 0.08), head: new THREE.SphereGeometry(0.13, 16, 12),
    dome: new THREE.SphereGeometry(0.17, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    brim: new THREE.TorusGeometry(0.17, 0.018, 6, 24).rotateX(Math.PI / 2),
    box: new THREE.BoxGeometry(1, 1, 1),
};

export function createLook(game) {
    function dress(s) {
        const r = s.userData.rig, [uni, gear, skin, dark, face] = r.materials;
        const old = [];
        const walk = o => { if (o === r.rifle) return; if (o.isMesh) old.push(o); o.children.forEach(walk); };
        walk(r.body);
        old.forEach(o => o.removeFromParent());
        r.small = r.small.filter(o => o.parent);
        const add = (to, geo, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
            const q = new THREE.Mesh(geo, m);
            q.position.set(x, y, z); q.scale.set(sx, sy, sz);
            q.castShadow = true; q.userData.owner = s; to.add(q);
        };
        for (const k of r.legs) add(k, G.thigh, uni, 0, -0.22, 0);
        for (const k of r.knees) {
            add(k, G.shin, uni, 0, -0.2, 0);
            add(k, G.box, dark, 0, -0.4, 0, 0.15, 0.16, 0.17);      // stivale
            add(k, G.box, dark, 0, -0.46, 0.07, 0.15, 0.08, 0.3);
        }
        for (const k of r.arms) add(k, G.arm, uni, 0, -0.14, 0);
        for (const k of r.elbows) { add(k, G.fore, uni, 0, -0.12, 0); add(k, G.head, skin, 0, -0.28, 0, 0.42, 0.5, 0.42); }
        const u = r.upper;
        add(u, G.hips, uni, 0, 0.05, 0, 1.1, 1, 0.8);
        add(u, G.chest, uni, 0, 0.38, 0, 1.25, 1, 0.75);
        add(u, G.box, gear, 0, 0.37, 0.12, 0.36, 0.34, 0.1);        // corpetto
        add(u, G.box, gear, 0, 0.37, -0.12, 0.36, 0.36, 0.1);
        for (const x of [-0.11, 0, 0.11]) add(u, G.box, gear, x, 0.24, 0.19, 0.09, 0.14, 0.06); // giberne
        add(u, G.box, dark, 0, 0.11, 0, 0.42, 0.06, 0.27);          // cinturone
        add(u, G.box, gear, 0, 0.36, -0.25, 0.3, 0.36, 0.16);       // zaino
        add(u, G.neck, skin, 0, 0.68, 0);
        add(r.head, G.head, face, 0, 0, 0, 0.95, 1.12, 1);
        add(r.head, G.dome, uni, 0, 0.04, -0.01, 1.05, 1, 1.15);
        add(r.head, G.brim, gear, 0, 0.045, -0.01, 1.05, 1, 1.15);
        const badge = new THREE.MeshBasicMaterial({ color: s.userData.role === 'medico' ? 0xffffff : s.userData.team === 'blue' ? 0x4da3ff : 0xff5a45 });
        add(r.arms[0], G.box, badge, 0, -0.1, 0, 0.17, 0.06, 0.17); // fascia di squadra
    }
    return () => { for (const s of game.soldiers) if (s.userData.dressed && s.userData.geared && !s.userData.looked) { s.userData.looked = true; dress(s); } };
}
