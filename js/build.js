import * as THREE from 'three';
import { addBox, heightAt, cellOf } from './world.js';

const SIZE = { sacchi: [5, 1, 1.1], infermeria: [4, 3, 2], campo: [4, 3, 2] };

export function place(game, kind, x, z, turned) {
    let [w, d, h] = SIZE[kind];
    if (turned) [w, d] = [d, w];
    const box = addBox(game.world, game.scene, x, z, w, d, h, kind === 'sacchi' ? 'sand' : 'tent');
    if (kind === 'sacchi') {
        box.visible = false;
        for (let row = 0; row < 3; row++)
            for (let i = 0; i < 5 - row % 2; i++) {
                const off = -2 + i + row % 2 * 0.5;
                const bag = addBox(game.world, game.scene, x + (turned ? 0 : off), z + (turned ? off : 0),
                    turned ? 0.8 : 0.96, turned ? 0.96 : 0.8, 0.34, 'sand', false);
                bag.position.y = heightAt(x, z) + 0.18 + row * 0.35;
            }
    } else {
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.4, 4).rotateY(Math.PI / 4), box.material);
        roof.position.set(x, heightAt(x, z) + 2.7, z);
        roof.scale.set(w / 4, 1, d / 4);
        game.scene.add(roof);
        if (kind === 'infermeria') for (const [cw, cd] of [[1.6, 0.45], [0.45, 1.6]])
            addBox(game.world, game.scene, x, z, cw, cd, 0.1, 'red', false).position.y += 3.4;
    }
    // libera i soldati rimasti dentro la struttura
    for (const s of game.soldiers) {
        if (game.world.blocked[cellOf(s.position.x) * Math.sqrt(game.world.blocked.length) + cellOf(s.position.z)]) {
            const p = game.nav.nearestWalkable(s.position.x, s.position.z);
            if (p) { s.position.x = p.x; s.position.z = p.z; s.userData.path = null; s.userData.goal = null; }
        }
    }
}

export function createPreview(game) {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false });
    const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    ghost.visible = false;
    game.scene.add(ghost);
    return {
        ghost,
        show(kind, p, turned, ok) {
            ghost.visible = !!(kind && p);
            if (!ghost.visible) return;
            let [w, d, h] = SIZE[kind];
            if (turned) [w, d] = [d, w];
            ghost.scale.set(w, h, d);
            ghost.position.set(p.x, heightAt(p.x, p.z) + h / 2, p.z);
            mat.color.set(ok ? 0x66ff88 : 0xff5544);
        },
    };
}
