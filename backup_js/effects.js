import * as THREE from 'three';

export function createEffects(scene) {
    const items = [];
    const dustGeo = new THREE.SphereGeometry(0.1, 5, 4);

    function tracer(a, b, color) {
        const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
        const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
        const line = new THREE.Line(geo, mat);
        scene.add(line);
        items.push({ obj: line, life: 0.08, max: 0.08, own: true, fadeLine: true });
    }

    function puff(pos, color = 0xb8aa84, count = 6, life = 0.8, spread = 0.5) {
        for (let i = 0; i < count; i++) {
            const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 });
            const m = new THREE.Mesh(dustGeo, mat);
            m.position.set(
                pos.x + (Math.random() - 0.5) * spread,
                pos.y + Math.random() * 0.2,
                pos.z + (Math.random() - 0.5) * spread
            );
            scene.add(m);
            items.push({
                obj: m, life: life * (0.7 + Math.random() * 0.6), max: life, mat, own: false,
                vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6),
            });
        }
    }

    const impact = (pos, color) => puff(pos, color, 4, 0.35, 0.2);

    function update(dt) {
        for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i];
            it.life -= dt;
            const k = Math.max(0, it.life / it.max);
            if (it.vel) {
                it.obj.position.addScaledVector(it.vel, dt);
                it.vel.y -= 2 * dt;
                it.obj.scale.multiplyScalar(1 + dt * 1.2);
                it.mat.opacity = 0.6 * k;
            }
            if (it.fadeLine) it.obj.material.opacity = 0.9 * k;
            if (it.life <= 0) {
                scene.remove(it.obj);
                if (it.own) { it.obj.geometry.dispose(); it.obj.material.dispose(); }
                else it.mat.dispose();
                items.splice(i, 1);
            }
        }
    }

    return { tracer, puff, impact, update };
}
