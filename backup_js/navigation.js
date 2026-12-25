import * as THREE from 'three';
import { MAP_SIZE } from './config.js';
import { cellOf, cellCenter, inMap } from './world.js';

const N = MAP_SIZE;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

function createHeap() {
    const a = [];
    const swap = (i, j) => { const t = a[i]; a[i] = a[j]; a[j] = t; };
    return {
        get size() { return a.length; },
        push(node) {
            a.push(node);
            let i = a.length - 1;
            while (i > 0) {
                const p = (i - 1) >> 1;
                if (a[p].f <= a[i].f) break;
                swap(p, i);
                i = p;
            }
        },
        pop() {
            const top = a[0];
            const last = a.pop();
            if (a.length) {
                a[0] = last;
                let i = 0;
                for (;;) {
                    const l = 2 * i + 1, r = l + 1;
                    let m = i;
                    if (l < a.length && a[l].f < a[m].f) m = l;
                    if (r < a.length && a[r].f < a[m].f) m = r;
                    if (m === i) break;
                    swap(m, i);
                    i = m;
                }
            }
            return top;
        },
    };
}

export function createNavigation(world) {
    const blocked = world.blocked;
    const walkCell = (cx, cz) => inMap(cx, cz) && blocked[cx * N + cz] !== 1;
    const freeCell = (cx, cz) => inMap(cx, cz) && !blocked[cx * N + cz];
    const walkAt = (x, z) => walkCell(cellOf(x), cellOf(z));

    function nearestCell(cx, cz, maxR) {
        if (freeCell(cx, cz)) return { x: cx, z: cz };
        for (let r = 1; r <= maxR; r++)
            for (let dx = -r; dx <= r; dx++)
                for (let dz = -r; dz <= r; dz++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
                    if (freeCell(cx + dx, cz + dz)) return { x: cx + dx, z: cz + dz };
                }
        return null;
    }

    function nearestWalkable(x, z) {
        const c = nearestCell(cellOf(x), cellOf(z), 8);
        return c ? new THREE.Vector3(cellCenter(c.x), 0, cellCenter(c.z)) : null;
    }

    function lineWalkable(a, b) {
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.max(1, Math.ceil(dist / 0.25));
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
            const ox = -(b.z - a.z) / (dist || 1) * 0.7, oz = (b.x - a.x) / (dist || 1) * 0.7;
            if (blocked[cellOf(x) * N + cellOf(z)] === 2 || !walkAt(x, z) || !walkAt(x + ox, z + oz) || !walkAt(x - ox, z - oz)) return false;
        }
        return true;
    }

    const octile = (ax, az, bx, bz) => {
        const dx = Math.abs(ax - bx), dz = Math.abs(az - bz);
        return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };

    function smooth(from, pts) {
        const out = [];
        let anchor = from;
        let i = 0;
        while (i < pts.length) {
            let j = pts.length - 1;
            while (j > i && !lineWalkable(anchor, pts[j])) j--;
            out.push(pts[j]);
            anchor = pts[j];
            i = j + 1;
        }
        return out;
    }

    const gScore = new Float32Array(N * N), parent = new Int32Array(N * N), closed = new Uint8Array(N * N);

    function findPath(from, to) {
        const s = nearestCell(cellOf(from.x), cellOf(from.z), 4);
        const g = nearestCell(cellOf(to.x), cellOf(to.z), 6);
        if (!s || !g) return null;
        const startI = s.x * N + s.z, goalI = g.x * N + g.z;
        if (startI === goalI) return [new THREE.Vector3(cellCenter(g.x), 0, cellCenter(g.z))];

        gScore.fill(Infinity); parent.fill(-1); closed.fill(0);
        const heap = createHeap();
        gScore[startI] = 0;
        heap.push({ i: startI, f: octile(s.x, s.z, g.x, g.z) });

        while (heap.size) {
            const { i } = heap.pop();
            if (closed[i]) continue;
            if (i === goalI) break;
            closed[i] = 1;
            const cx = Math.floor(i / N), cz = i % N;
            for (const [dx, dz, cost] of DIRS) {
                const nx = cx + dx, nz = cz + dz;
                if (!walkCell(nx, nz)) continue;
                if (dx && dz && (!walkCell(cx + dx, cz) || !walkCell(cx, cz + dz))) continue;
                const ni = nx * N + nz;
                if (closed[ni]) continue;
                const ng = gScore[i] + cost + (blocked[ni] === 2 ? 1.5 : 0) + ([ni - 1, ni + 1, ni - N, ni + N].some(k => blocked[k] === 1) ? 1 : 0);
                if (ng < gScore[ni]) {
                    gScore[ni] = ng;
                    parent[ni] = i;
                    heap.push({ i: ni, f: ng + octile(nx, nz, g.x, g.z) });
                }
            }
        }
        if (parent[goalI] === -1) return null;

        const cells = [];
        for (let c = goalI; c !== -1; c = parent[c]) cells.push(c);
        cells.reverse();
        const pts = cells.slice(1).map(c =>
            new THREE.Vector3(cellCenter(Math.floor(c / N)), 0, cellCenter(c % N)));
        return smooth(from, pts);
    }

    return { walkCell, walkAt, findPath, nearestWalkable };
}
