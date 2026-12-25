
import * as THREE from 'three';

export function createTerrain(scene) {

    const obstacles = [];
    const obstacleMeshes = [];
    const bases = {};

    function createBase(team, x, color, label) {
        const group = new THREE.Group();
        group.position.set(x, 0, 0);
        const platform = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.18, 32), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
        platform.position.y = 0.09;
        group.add(platform);
        const marker = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.9, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12 }));
        marker.position.set(0, 1.05, 0);
        group.add(marker);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.12, 8, 48), new THREE.MeshBasicMaterial({ color }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.2;
        group.add(ring);
        scene.add(group);
        bases[team] = { position: new THREE.Vector3(x, 0, 0), radius: 4.5, mesh: group, label };
    }
    createBase('blue', -42, 0x638dbb, 'BASE ALLEATA');
    createBase('red', 42, 0xb85e50, 'BASE NEMICA');

    function createGroundTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Impossibile creare la texture del terreno.');

        const image = context.createImageData(canvas.width, canvas.height);
        let seed = 12648430;
        function random() {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        }

        for (let i = 0; i < image.data.length; i += 4) {
            const variation = random() * 28;
            image.data[i] = 91 + variation;
            image.data[i + 1] = 101 + variation;
            image.data[i + 2] = 68 + variation * 0.7;
            image.data[i + 3] = 255;
        }
        context.putImageData(image, 0, 0);

        for (let i = 0; i < 1800; i++) {
            const shade = random() > 0.5 ? 'rgba(170,151,104,0.16)' : 'rgba(42,53,37,0.16)';
            const size = 2 + random() * 10;
            context.fillStyle = shade;
            context.fillRect(random() * 512, random() * 512, size, size * (0.4 + random()));
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(1.5, 1.5);
        texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    }

    // Terreno
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(100, 100),
        new THREE.MeshStandardMaterial({
            map: createGroundTexture(),
            roughness: 1
        })
    );

    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.name = 'ground';

    scene.add(ground);

    // Griglia
    const grid = new THREE.GridHelper(
        100, 100, 0x657252, 0x82906b
    );

    grid.position.y = 0.02;
    grid.material.transparent = true;
    grid.material.opacity = 0.05;

    scene.add(grid);

    // Strada sterrata e zone di terreno calpestato per rompere la superficie uniforme.
    const trackMaterial = new THREE.MeshStandardMaterial({ color: 0x746d4d, roughness: 1, transparent: true, opacity: 0.85 });
    const trackSegments = [
        { x: -32, z: 2, length: 18, angle: -0.08 },
        { x: -15, z: 0.5, length: 17, angle: -0.03 },
        { x: 2, z: 0, length: 17, angle: 0.02 },
        { x: 19, z: 0.8, length: 17, angle: 0.08 },
        { x: 34, z: 2, length: 14, angle: 0.12 }
    ];
    for (const segment of trackSegments) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(segment.length, 0.025, 4.2), trackMaterial);
        track.position.set(segment.x, 0.035, segment.z);
        track.rotation.y = segment.angle;
        scene.add(track);
    }

    const groundPatchColors = [0x707a50, 0x5e6a43, 0x7d7954, 0x8a7653];
    for (let i = 0; i < 48; i++) {
        const x = Math.sin(i * 19.17) * 43;
        const z = Math.cos(i * 11.31) * 41;
        const radius = 0.8 + (i % 5) * 0.42;
        const patch = new THREE.Mesh(
            new THREE.CircleGeometry(radius, 14),
            new THREE.MeshStandardMaterial({ color: groundPatchColors[i % groundPatchColors.length], roughness: 1, transparent: true, opacity: 0.22 })
        );
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(x, 0.028, z);
        patch.rotation.z = Math.sin(i * 3.7) * 0.7;
        scene.add(patch);
    }

    function crater(x, z, radius) {
        const center = new THREE.Mesh(
            new THREE.CircleGeometry(radius, 20),
            new THREE.MeshStandardMaterial({ color: 0x4c4a3c, roughness: 1, transparent: true, opacity: 0.72 })
        );
        center.rotation.x = -Math.PI / 2;
        center.position.set(x, 0.035, z);
        scene.add(center);

        const rim = new THREE.Mesh(
            new THREE.TorusGeometry(radius * 0.82, 0.12, 6, 24),
            new THREE.MeshStandardMaterial({ color: 0x777052, roughness: 1 })
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.set(x, 0.06, z);
        scene.add(rim);
    }
    crater(-22, 3, 2.2);
    crater(24, -2, 1.7);
    crater(3, 16, 1.4);

    // Crea ostacoli e registra la loro area di ingombro
    function obstacle(x, z, width, height, depth, color, rotation = 0) {

        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(width, height, depth),
            new THREE.MeshStandardMaterial({
                color,
                roughness: 1
            })
        );

        mesh.position.set(x, height / 2, z);
        mesh.rotation.y = rotation;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        scene.add(mesh);

        obstacleMeshes.push(mesh);

        obstacles.push({
            x,
            z,
            radius: Math.sqrt(
                width * width + depth * depth
            ) / 2 + 0.45
        });

        return mesh;
    }

    function ruinedBuilding(x, z, width, depth, height, color) {
        obstacle(x, z, width, height, depth, color);

        const roof = new THREE.Mesh(
            new THREE.BoxGeometry(width + 0.45, 0.24, depth + 0.45),
            new THREE.MeshStandardMaterial({ color: 0x514f47, roughness: 1 })
        );
        roof.position.set(x, height + 0.08, z);
        roof.castShadow = true;
        scene.add(roof);

        const windowMaterial = new THREE.MeshStandardMaterial({
            color: 0x343a35,
            roughness: 1
        });
        for (const side of [-1, 1]) {
            const opening = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.62, 0.06), windowMaterial);
            opening.position.set(x + side * width * 0.24, 1.95, z + depth / 2 + 0.04);
            scene.add(opening);
        }
    }

    function wreck(x, z, rotation) {
        obstacle(x, z, 3.8, 0.95, 1.9, 0x4c5148, rotation);

        const cabin = new THREE.Mesh(
            new THREE.BoxGeometry(1.5, 0.75, 1.55),
            new THREE.MeshStandardMaterial({ color: 0x424840, roughness: 1 })
        );
        cabin.position.set(x - Math.sin(rotation) * 0.18, 1.3, z + Math.cos(rotation) * 0.18);
        cabin.rotation.y = rotation;
        cabin.castShadow = true;
        scene.add(cabin);

        const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x242723, roughness: 1 });
        for (const side of [-1, 1]) {
            for (const end of [-1, 1]) {
                const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 10), wheelMaterial);
                wheel.position.set(x + end * 1.1, 0.36, z + side * 0.82);
                wheel.rotation.z = Math.PI / 2;
                scene.add(wheel);
            }
        }
    }

    function shrub(x, z, size) {
        const foliage = new THREE.MeshStandardMaterial({ color: 0x384a32, roughness: 1 });
        const obstacleRecord = { x, z, radius: size + 0.35 };
        const centers = [
            [-size * 0.45, size * 0.36, 0],
            [size * 0.35, size * 0.48, size * 0.12],
            [0, size * 0.58, -size * 0.35]
        ];
        for (const [offsetX, height, offsetZ] of centers) {
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(size * 0.62, 8, 6), foliage);
            mesh.position.set(x + offsetX, height, z + offsetZ);
            mesh.scale.y = 0.72;
            mesh.castShadow = true;
            scene.add(mesh);
            obstacleMeshes.push(mesh);
        }
        obstacles.push(obstacleRecord);
    }

    // Muri in pietra e parapetti di sacchi disposti a copertura delle corsie.
    obstacle(-7, 0, 6, 1.3, 0.7, 0x77796c);
    obstacle(8, -4, 6, 1.4, 0.8, 0x77796c);
    obstacle(-3, -6, 4, 0.8, 1, 0xa18b68);
    obstacle(6, 6, 4, 0.8, 1, 0xa18b68);
    obstacle(-25, -13, 6, 0.8, 0.55, 0x918066, -0.12);
    obstacle(-21, 17, 5, 0.75, 0.5, 0x9a8868, 0.18);
    obstacle(23, 14, 7, 0.85, 0.55, 0x918066, -0.2);
    obstacle(29, -14, 5, 0.75, 0.5, 0x9a8868, 0.12);

    ruinedBuilding(-15, -11, 7, 6, 3.6, 0x77746b);
    ruinedBuilding(15, 11, 7, 6, 3.6, 0x77746b);
    wreck(-24, 7, -0.22);
    wreck(25, -8, 0.32);

    for (const [x, z, size] of [
        [-19, 5, 1.2], [-10, 16, 1.05], [3, -17, 1.15],
        [20, 15, 1.2], [-30, -4, 1.1], [31, 4, 1.2],
        [-5, 20, 0.95], [8, -19, 1.0]
    ]) {
        shrub(x, z, size);
    }

    const treeMaterials = [
        new THREE.MeshStandardMaterial({ color: 0x354c32, roughness: 1 }),
        new THREE.MeshStandardMaterial({ color: 0x405438, roughness: 1 }),
        new THREE.MeshStandardMaterial({ color: 0x2d422d, roughness: 1 })
    ];
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x55452f, roughness: 1 });
    for (let i = 0; i < 18; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const x = side * (25 + (i * 7 % 15));
        const z = (i * 19 % 66) - 33;
        if (Math.hypot(x + 42, z) < 8 || Math.hypot(x - 42, z) < 8) continue;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.25, 2.2, 7), trunkMaterial);
        trunk.position.set(x, 1.1, z);
        trunk.castShadow = true;
        scene.add(trunk);

        const crownParts = [
            { dx: 0, dy: 2.65, dz: 0, scale: [1.05, 0.9, 1.05] },
            { dx: -0.55, dy: 2.35, dz: 0.2, scale: [0.78, 0.76, 0.82] },
            { dx: 0.5, dy: 2.45, dz: -0.25, scale: [0.82, 0.78, 0.78] }
        ];
        obstacleMeshes.push(trunk);
        for (let partIndex = 0; partIndex < crownParts.length; partIndex++) {
            const part = crownParts[partIndex];
            const crown = new THREE.Mesh(
                new THREE.SphereGeometry(1, 10, 8),
                treeMaterials[(i + partIndex) % treeMaterials.length]
            );
            crown.position.set(x + part.dx, part.dy, z + part.dz);
            crown.scale.set(part.scale[0], part.scale[1], part.scale[2]);
            crown.castShadow = true;
            scene.add(crown);
            obstacleMeshes.push(crown);
        }
        obstacles.push({ x, z, radius: 1.7 });
    }

    return {
        ground,
        obstacles,
        obstacleMeshes,
        bases
    };
}
