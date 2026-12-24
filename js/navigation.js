
import * as THREE from 'three';

const GRID_SIZE = 100;
const HALF_SIZE = GRID_SIZE / 2;

const DIRECTIONS = [
    [0, -1, 1],
    [0, 1, 1],
    [-1, 0, 1],
    [1, 0, 1],
    [-1, -1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [1, 1, Math.SQRT2]
];

export function createNavigation(obstacles) {

    const blocked = Array.from(
        { length: GRID_SIZE },
        () => Array(GRID_SIZE).fill(false)
    );

    function blockObstacle(obstacle) {

        const minX = Math.floor(
            obstacle.x - obstacle.radius + HALF_SIZE
        );

        const maxX = Math.floor(
            obstacle.x + obstacle.radius + HALF_SIZE
        );

        const minZ = Math.floor(
            obstacle.z - obstacle.radius + HALF_SIZE
        );

        const maxZ = Math.floor(
            obstacle.z + obstacle.radius + HALF_SIZE
        );

        for (let x = minX; x <= maxX; x++) {
            for (let z = minZ; z <= maxZ; z++) {

                if (
                    x < 0 || x >= GRID_SIZE ||
                    z < 0 || z >= GRID_SIZE
                ) continue;

                const worldX = x - HALF_SIZE + 0.5;
                const worldZ = z - HALF_SIZE + 0.5;

                const dx = worldX - obstacle.x;
                const dz = worldZ - obstacle.z;

                if (
                    dx * dx + dz * dz <=
                    obstacle.radius * obstacle.radius
                ) {
                    blocked[x][z] = true;
                }
            }
        }
    }

    // Costruzione della griglia degli ostacoli
    for (const obstacle of obstacles) {
        blockObstacle(obstacle);
    }

    function addObstacle(obstacle) {
        blockObstacle(obstacle);
    }

    function toCell(value) {
        return Math.floor(value + HALF_SIZE);
    }

    function toWorld(value) {
        return value - HALF_SIZE + 0.5;
    }

    function valid(x, z) {
        return (
            x >= 0 &&
            z >= 0 &&
            x < GRID_SIZE &&
            z < GRID_SIZE
        );
    }

    function isWalkable(x, z) {
        return valid(x, z) && !blocked[x][z];
    }

    // Trova una cella libera nelle vicinanze
    function findNearestFree(x, z) {

        if (isWalkable(x, z)) return { x, z };

        for (let radius = 1; radius <= 8; radius++) {

            for (let dx = -radius; dx <= radius; dx++) {
                for (let dz = -radius; dz <= radius; dz++) {

                    if (
                        Math.abs(dx) !== radius &&
                        Math.abs(dz) !== radius
                    ) continue;

                    const nx = x + dx;
                    const nz = z + dz;

                    if (isWalkable(nx, nz)) {
                        return { x: nx, z: nz };
                    }
                }
            }
        }

        return null;
    }

    function heuristic(a, b) {

        const dx = Math.abs(a.x - b.x);
        const dz = Math.abs(a.z - b.z);

        return Math.max(dx, dz) +
            (Math.SQRT2 - 1) * Math.min(dx, dz);
    }

    function findPath(start, destination) {

        let startCell = {
            x: toCell(start.x),
            z: toCell(start.z)
        };

        let endCell = {
            x: toCell(destination.x),
            z: toCell(destination.z)
        };

        startCell = findNearestFree(startCell.x, startCell.z);
        endCell = findNearestFree(endCell.x, endCell.z);

        if (!startCell || !endCell) return [];

        if (
            startCell.x === endCell.x &&
            startCell.z === endCell.z
        ) {
            return [destination.clone()];
        }

        const open = [startCell];

        const gScore = new Map();
        const cameFrom = new Map();

        const key = (x, z) => `${x},${z}`;

        gScore.set(key(startCell.x, startCell.z), 0);

        const closed = new Set();

        while (open.length > 0) {

            open.sort((a, b) => {

                const scoreA =
                    gScore.get(key(a.x, a.z)) +
                    heuristic(a, endCell);

                const scoreB =
                    gScore.get(key(b.x, b.z)) +
                    heuristic(b, endCell);

                return scoreA - scoreB;
            });

            const current = open.shift();

            const currentKey = key(current.x, current.z);

            if (closed.has(currentKey)) continue;

            if (
                current.x === endCell.x &&
                current.z === endCell.z
            ) {

                const path = [];

                let node = current;

                while (node) {

                    path.unshift(
                        new THREE.Vector3(
                            toWorld(node.x),
                            0,
                            toWorld(node.z)
                        )
                    );

                    node = cameFrom.get(key(node.x, node.z));
                }

                return path;
            }

            closed.add(currentKey);

            for (const [dx, dz, cost] of DIRECTIONS) {

                const nx = current.x + dx;
                const nz = current.z + dz;

                if (!isWalkable(nx, nz)) continue;

                // Evita di tagliare gli angoli degli ostacoli
                if (dx !== 0 && dz !== 0) {

                    if (
                        !isWalkable(current.x + dx, current.z) ||
                        !isWalkable(current.x, current.z + dz)
                    ) continue;
                }

                const nextKey = key(nx, nz);

                if (closed.has(nextKey)) continue;

                const tentative =
                    gScore.get(currentKey) + cost;

                if (
                    tentative <
                    (gScore.get(nextKey) ?? Infinity)
                ) {

                    cameFrom.set(nextKey, current);

                    gScore.set(nextKey, tentative);

                    open.push({ x: nx, z: nz });
                }
            }
        }

        return [];
    }

    function isWalkablePosition(x, z) {
        return isWalkable(toCell(x), toCell(z));
    }

    function nearestWalkablePosition(x, z) {
        const cell = findNearestFree(toCell(x), toCell(z));
        return cell ? new THREE.Vector3(toWorld(cell.x), 0, toWorld(cell.z)) : null;
    }

    return { findPath, isWalkablePosition, nearestWalkablePosition, addObstacle };
}
