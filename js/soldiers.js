
import * as THREE from 'three';

export function createSoldiers(scene) {

    const soldiers = [];

    function createSoldier(x, z, team) {

        const group = new THREE.Group();

        const uniformColor = team === 'blue'
            ? 0x536d46
            : 0x875047;

        // Corpo
        const body = new THREE.Mesh(
            new THREE.CylinderGeometry(0.25, 0.32, 0.8, 8),
            new THREE.MeshStandardMaterial({
                color: uniformColor
            })
        );

        body.position.y = 0.65;
        group.add(body);

        // Zaino e arti separati rendono la sagoma leggibile dall'alto.
        const backpack = new THREE.Mesh(
            new THREE.BoxGeometry(0.34, 0.42, 0.2),
            new THREE.MeshStandardMaterial({ color: team === 'blue' ? 0x3e5038 : 0x684039, roughness: 1 })
        );
        backpack.position.set(0, 0.72, -0.25);
        group.add(backpack);

        const limbMaterial = new THREE.MeshStandardMaterial({ color: uniformColor, roughness: 1 });
        const legParts = [];
        const bootParts = [];
        const armParts = [];
        for (const side of [-1, 1]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.48, 7), limbMaterial);
            leg.position.set(side * 0.14, 0.25, 0);
            group.add(leg);
            legParts.push({ mesh: leg, side, basePosition: leg.position.clone() });
            const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.25), new THREE.MeshStandardMaterial({ color: 0x292a25 }));
            boot.position.set(side * 0.14, 0.055, 0.06);
            group.add(boot);
            bootParts.push({ mesh: boot, side, basePosition: boot.position.clone() });
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.43, 7), limbMaterial);
            arm.position.set(side * 0.28, 0.79, 0.16);
            arm.rotation.x = Math.PI / 2.8;
            arm.rotation.z = side * -0.25;
            group.add(arm);
            armParts.push({
                mesh: arm,
                side,
                basePosition: arm.position.clone(),
                baseRotationX: arm.rotation.x,
                baseRotationZ: arm.rotation.z
            });
        }

        // Testa
        const head = new THREE.Mesh(
            new THREE.SphereGeometry(0.17, 10, 8),
            new THREE.MeshStandardMaterial({
                color: 0xc49b78
            })
        );

        head.position.y = 1.17;
        group.add(head);

        // Casco
        const helmet = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 10, 8),
            new THREE.MeshStandardMaterial({
                color: 0x35452e
            })
        );

        helmet.scale.y = 0.6;
        helmet.position.y = 1.29;
        group.add(helmet);

        // Arma
        const weapon = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.12, 0.85),
            new THREE.MeshStandardMaterial({
                color: 0x252822,
                metalness: 0.3
            })
        );

        weapon.position.set(0.2, 0.85, 0.35);
        group.add(weapon);

        // Indicatore selezione
        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.48, 0.58, 32),
            new THREE.MeshBasicMaterial({
                color: 0xe7ca72,
                side: THREE.DoubleSide
            })
        );

        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        ring.visible = false;

        group.add(ring);

        // Barra salute: sfondo
        const healthBackground = new THREE.Mesh(
            new THREE.PlaneGeometry(0.85, 0.1),
            new THREE.MeshBasicMaterial({
                color: 0x301c19,
                side: THREE.DoubleSide
            })
        );

        healthBackground.rotation.x = -Math.PI / 2;
        healthBackground.position.set(0, 1.65, 0);

        group.add(healthBackground);

        // Barra salute: valore
        const healthBar = new THREE.Mesh(
            new THREE.PlaneGeometry(0.85, 0.1),
            new THREE.MeshBasicMaterial({
                color: 0x83b65b,
                side: THREE.DoubleSide
            })
        );

        healthBar.rotation.x = -Math.PI / 2;
        healthBar.position.set(0, 1.66, 0);

        group.add(healthBar);

        group.position.set(x, 0, z);

        group.userData = {
            team,
            selected: false,
            target: null,
            speed: 2.5,

            ring,

            health: 100,
            maxHealth: 100,
            healthBackground,
            healthBar,
            corpseBlockers: [body, backpack, head, helmet],
            animationParts: {
                body,
                backpack,
                head,
                helmet,
                weapon,
                legParts,
                bootParts,
                armParts,
                bodyBaseY: body.position.y,
                backpackBaseY: backpack.position.y,
                headBaseY: head.position.y,
                helmetBaseY: helmet.position.y,
                weaponBaseY: weapon.position.y,
                weaponBaseZ: weapon.position.z
            },

            enemyTarget: null,
            fireCooldown: 0,
            dead: false,
            corpse: false,
            moving: false,
            aimTime: 0,
            aimTarget: null,
            animationTime: Math.abs(x * 1.7 + z * 2.3) % 6,
            recoil: 0,
            hitReaction: 0,
            fallProgress: 0,
            crouchProgress: 0
        };

        group.traverse(object => {

            if (object.isMesh) {

                object.castShadow = true;
                object.userData.soldier = group;

            }
        });

        scene.add(group);
        soldiers.push(group);

        return group;
    }

    // Squadre in due ranghi sfalsati, con corsie distinte per ridurre gli ingorghi iniziali.
    const blueColumns = 4;
    for (let i = 0; i < 8; i++) {
        const rank = Math.floor(i / blueColumns);
        const column = i % blueColumns;
        const lane = (column - (blueColumns - 1) / 2) * 2.8;
        const x = -39 - rank * 2.6;
        const z = lane;
        createSoldier(x, z, 'blue');
    }

    const redColumns = 3;
    for (let i = 0; i < 5; i++) {
        const rank = Math.floor(i / redColumns);
        const column = i % redColumns;
        const columnsInRank = Math.min(redColumns, 5 - rank * redColumns);
        const lane = (column - (columnsInRank - 1) / 2) * 2.8;
        const x = 39 + rank * 2.6;
        const z = lane;
        createSoldier(x, z, 'red');
    }

    return soldiers;
}
