import * as THREE from 'three';

export const TW = 1.1, TD = 1.4; // mezza larghezza e profondità

export function buildTrenches(scene, segs, heightAt, trenchDist) {
    const floor = [], wall = [], lip = [], bags = [];
    const quad = (out, a, b, c, d) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    const at = ([x, z], y = heightAt(x, z)) => [x, y, z];
    const outside = p => trenchDist(...p) >= TW - 0.02;
    function ribbon(f, n) {
        for (let i = 0; i < n; i++) {
            const a = i / n, b = (i + 1) / n, m = (a + b) / 2;
            quad(floor, at(f(a, 0)), at(f(b, 0)), at(f(b, TW)), at(f(a, TW)));
            if (outside(f(m, TW + 0.03))) {
                const A = at(f(a, TW + 0.02))[1], B = at(f(b, TW + 0.02))[1];
                quad(wall, at(f(a, TW), A - TD), at(f(b, TW), B - TD), at(f(b, TW), B + 0.02), at(f(a, TW), A + 0.02));
                if (i % 2) bags.push([...f(m, TW + 0.35), f(a, TW), f(b, TW)]);
            }
            const R = [TW, 1.6, 2.2, 2.9, 3.6];
            for (let k = 0; k < 4; k++) {
                if (!outside(f(m, (R[k] + R[k + 1]) / 2))) continue;
                const v = (t, r) => { const p = f(t, r); return at(p, heightAt(...(r === TW ? f(t, TW + 0.02) : p)) + 0.02); };
                quad(lip, v(a, R[k]), v(b, R[k]), v(b, R[k + 1]), v(a, R[k + 1]));
            }
        }
    }
    for (const [ax, az, bx, bz] of segs) {
        const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
        for (const k of [-1, 1]) ribbon((t, r) => [ax + ux * len * t - uz * r * k, az + uz * len * t + ux * r * k], Math.ceil(len / 0.5));
        for (const [cx, cz] of [[ax, az], [bx, bz]]) ribbon((t, r) => [cx + Math.cos(t * 6.2832) * r, cz + Math.sin(t * 6.2832) * r], 24);
    }
    for (const [verts, color] of [[floor, 0x4a3826], [wall, 0x67503a], [lip, 0x6f5b3c]]) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide, flatShading: true }));
        mesh.receiveShadow = true;
        scene.add(mesh);
    }
    const im = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.4, 3, 8).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xa8946a, roughness: 1 }), bags.length);
    const o = new THREE.Object3D();
    bags.forEach(([x, z, a, b], i) => {
        o.position.set(x, heightAt(x, z) + 0.12, z);
        o.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
        o.scale.set(1, 0.7, 1);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
    });
    im.castShadow = im.receiveShadow = true;
    scene.add(im);
}
