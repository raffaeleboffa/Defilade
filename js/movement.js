
import * as THREE from 'three';

export function createMovement(soldiers, navigation, scene, obstacleMeshes = [], coverObjects = []) {

    const COLLISION_DISTANCE = 0.82;
    const AVOIDANCE_DISTANCE = 1.5;

    const angles = [
        0,
        25, 45, 65, 85,
        -25, -45, -65, -85
    ];

    // Il combattimento usa un raggio semplice e lineare, adatto al prototipo.
    const ATTACK_RANGE = 14;
    const DAMAGE_PER_SHOT = 12;
    const BASE_RADIUS = 4.5;
    const bases = { blue: new THREE.Vector3(-42, 0, 0), red: new THREE.Vector3(42, 0, 0) };
    const baseProgress = { blue: 0, red: 0 };
    const teamCounts = {
        blue: soldiers.filter(soldier => soldier.userData.team === 'blue').length,
        red: soldiers.filter(soldier => soldier.userData.team === 'red').length
    };
    const teamSlots = { blue: 0, red: 0 };
    for (const soldier of soldiers) {
        const team = soldier.userData.team;
        const columns = Math.min(teamCounts[team], teamCounts[team] > 5 ? 4 : 3);
        const slot = teamSlots[team]++;
        const rank = Math.floor(slot / columns);
        const column = slot % columns;
        const columnsInRank = Math.min(columns, teamCounts[team] - rank * columns);
        soldier.userData.teamSlot = slot;
        soldier.userData.teamRank = rank;
        soldier.userData.teamLane = (column - (columnsInRank - 1) / 2) * 2.8;
    }
    let winner = null;
    const raycaster = new THREE.Raycaster();
    const projectiles = [];
    const shotBlockers = obstacleMeshes.slice();

    function finishMatch(result, reason = 'base') {
        if (winner) return;
        winner = result;
        for (const soldier of soldiers) {
            if (soldier.userData.dead) continue;
            soldier.userData.target = null;
            soldier.userData.enemyTarget = null;
            soldier.userData.moving = false;
        }
        for (const projectile of projectiles) {
            scene.remove(projectile.mesh);
            projectile.mesh.geometry.dispose();
            projectile.mesh.material.dispose();
        }
        projectiles.length = 0;
        const status = document.getElementById('game-status');
        if (status) {
            status.textContent = result === 'draw'
                ? reason === 'elimination' ? 'PAREGGIO: NESSUNA SQUADRA SOPRAVVISSUTA' : 'PAREGGIO: BASI CONQUISTATE INSIEME'
                : result === 'blue'
                    ? reason === 'elimination' ? 'VITTORIA: NEMICO ELIMINATO' : 'VITTORIA: BASE NEMICA CONQUISTATA'
                    : reason === 'elimination' ? 'SCONFITTA: SQUADRA ELIMINATA' : 'SCONFITTA: BASE ALLEATA CONQUISTATA';
        }
        window.dispatchEvent(new CustomEvent('gameover', { detail: { winner: result, reason } }));
    }

    function hasClearShot(from, to) {
        const origin = from.position.clone().add(new THREE.Vector3(0, 0.68, 0));
        const destination = to.position.clone().add(new THREE.Vector3(0, 0.68, 0));
        const direction = destination.sub(origin);
        const distance = direction.length();
        raycaster.set(origin, direction.normalize());
        raycaster.far = distance;
        return raycaster.intersectObjects(shotBlockers, false).length === 0;
    }

    function fire(soldier, target) {
        const data = soldier.userData;
        const start = soldier.position.clone().add(new THREE.Vector3(0, 0.68, 0));
        const end = target.position.clone().add(new THREE.Vector3(0, 0.68, 0));
        const shotVector = end.clone().sub(start);
        const distance = shotVector.length();
        const targetData = target.userData;
        const now = performance.now();
        const rangePenalty = Math.pow(distance / ATTACK_RANGE, 1.25) * 0.34;
        const aimBonus = Math.min(0.18, data.aimTime * 0.09);
        const movingPenalty = (data.moving ? 0.18 : 0) + (targetData.moving ? 0.12 : 0);
        const coverPenalty = targetData.aiState === 'in-cover' ? 0.2 : 0;
        const suppressionPenalty = now < (data.suppressedUntil || 0) ? 0.14 : 0;
        const accuracy = THREE.MathUtils.clamp(
            0.78 - rangePenalty + aimBonus - movingPenalty - coverPenalty - suppressionPenalty,
            0.12,
            0.9
        );
        const hit = Math.random() < accuracy;
        if (!hit) {
            const spread = Math.max(0.2, distance * (1 - accuracy) * 0.24);
            const angle = Math.random() * Math.PI * 2;
            end.x += Math.cos(angle) * spread;
            end.z += Math.sin(angle) * spread;
            end.y += (Math.random() * 2 - 1) * spread * 0.35;
        }
        targetData.suppressedUntil = now + (hit ? 500 : 800);
        const direction = end.clone().sub(start);
        const length = direction.length();
        const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.035, 0.035, length, 6),
            new THREE.MeshBasicMaterial({ color: soldier.userData.team === 'blue' ? 0xffe078 : 0xff7048 })
        );
        mesh.position.copy(start).add(end).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
        scene.add(mesh);
        projectiles.push({ mesh, life: 0.12 });
        const damage = Math.max(5, Math.round(DAMAGE_PER_SHOT * (1 - distance / ATTACK_RANGE * 0.35)));
        return { hit, damage };
    }

    function updateAnimations(delta) {
        for (const soldier of soldiers) {
            const data = soldier.userData;
            const parts = data.animationParts;
            data.animationTime += delta;
            data.recoil = Math.max(0, data.recoil - delta * 5);
            data.hitReaction = Math.max(0, data.hitReaction - delta * 2.5);

            if (data.dead) {
                if (!data.corpse || data.fallProgress >= 1) continue;
                data.fallProgress = Math.min(1, data.fallProgress + delta / 0.4);
                const fall = data.fallProgress * data.fallProgress * (3 - 2 * data.fallProgress);
                soldier.rotation.z = THREE.MathUtils.lerp(data.fallStartRotation, Math.PI / 2, fall);
                soldier.position.y = THREE.MathUtils.lerp(data.fallStartY, 0.35, fall);
                if (data.fallProgress === 1) data.animationState = 'dead';
                continue;
            }

            const isMoving = data.moving;
            const isCovered = data.aiState === 'in-cover';
            const isTakingCover = data.aiState === 'seeking-cover';
            const crouchTarget = isCovered ? 1 : isTakingCover ? 0.45 : 0;
            data.crouchProgress += (crouchTarget - data.crouchProgress) * Math.min(1, delta * 8);
            const crouch = data.crouchProgress;
            const gait = isMoving ? 1 : 0;
            const phase = data.animationTime * (isMoving ? 9 : 2);
            const bounce = isMoving ? Math.abs(Math.sin(phase)) * 0.035 : Math.sin(phase) * 0.012;

            if (data.recoil > 0.25) data.animationState = 'shoot';
            else if (isCovered) data.animationState = 'cover';
            else if (isTakingCover) data.animationState = 'seeking-cover';
            else if (data.aiState === 'repositioning' && isMoving) data.animationState = 'reposition';
            else if (isMoving) data.animationState = 'move';
            else if (data.enemyTarget) data.animationState = 'aim';
            else data.animationState = 'idle';

            parts.body.position.y = parts.bodyBaseY - crouch * 0.17 + bounce;
            parts.body.rotation.z = Math.sin(data.animationTime * 24) * data.hitReaction * 0.4;
            parts.backpack.position.y = parts.backpackBaseY - crouch * 0.13 + bounce * 0.5;
            parts.head.position.y = parts.headBaseY - crouch * 0.22 + bounce;
            parts.helmet.position.y = parts.helmetBaseY - crouch * 0.22 + bounce;
            parts.weapon.position.y = parts.weaponBaseY - crouch * 0.16;
            parts.weapon.position.z = parts.weaponBaseZ - data.recoil * 0.16;

            for (const part of parts.legParts) {
                const step = Math.sin(phase + (part.side > 0 ? Math.PI : 0));
                part.mesh.position.y = part.basePosition.y - crouch * 0.05 + Math.abs(step) * gait * 0.025;
                part.mesh.rotation.x = step * gait * 0.5 + crouch * 0.45;
            }
            for (const part of parts.bootParts) {
                const step = Math.sin(phase + (part.side > 0 ? Math.PI : 0));
                part.mesh.position.y = part.basePosition.y - crouch * 0.035;
                part.mesh.position.z = part.basePosition.z + step * gait * 0.12;
                part.mesh.rotation.x = step * gait * 0.35;
            }
            for (const part of parts.armParts) {
                part.mesh.position.y = part.basePosition.y - crouch * 0.1;
                part.mesh.rotation.x = part.baseRotationX - crouch * 0.22 - (data.enemyTarget ? 0.08 : 0) + data.recoil * 0.22;
                part.mesh.rotation.z = part.baseRotationZ + part.side * crouch * 0.08;
            }
        }
    }

    function updateCombat(delta) {
        for (const soldier of soldiers) {
            const data = soldier.userData;
            if (data.dead) continue;
            data.fireCooldown = Math.max(0, (data.fireCooldown || 0) - delta);

            // Gli ordini manuali restano prioritari per 8 secondi.
            if (data.manualOrderUntil && data.manualOrderUntil <= performance.now()) data.manualOrderUntil = 0;
            const enemyTeam = data.team === 'blue' ? 'red' : 'blue';
            const visibleEnemies = soldiers.filter(other => !other.userData.dead && other.userData.team === enemyTeam && soldier.position.distanceTo(other.position) <= 24 && (hasClearShot(soldier, other) || hasClearShot(other, soldier)));
            data.threat = visibleEnemies.sort((a, b) => soldier.position.distanceToSquared(a.position) - soldier.position.distanceToSquared(b.position))[0] || null;
            if (data.threat) data.lastThreatAt = performance.now();

            const manualOrderActive = (data.manualOrderUntil || 0) > performance.now();
            // Mantieni il riparo fino a quando il bersaglio si sposta o il giocatore ordina altro.
            if (data.aiState === 'seeking-cover' && !manualOrderActive && data.coverTarget) {
                if (soldier.position.distanceTo(data.coverTarget) > 0.9) {
                    data.target = data.coverTarget.clone();
                    data.enemyTarget = null;
                } else {
                    data.target = null;
                    data.aiState = 'in-cover';
                    data.coverHoldUntil = performance.now() + 1000;
                }
            }

            // Quando un nemico entra in visuale, scegli un ostacolo vicino che interrompa il fuoco.
            const threatDistance = data.threat ? soldier.position.distanceTo(data.threat.position) : Infinity;
            const shouldSeekCover = data.health <= data.maxHealth * 0.75 ||
                data.teamSlot % 3 === 0 || threatDistance <= 7;
            if (data.threat && soldier.position.distanceTo(data.threat.position) <= 18 && hasClearShot(data.threat, soldier) && shouldSeekCover && !manualOrderActive && data.aiState !== 'seeking-cover' && data.aiState !== 'in-cover' && performance.now() >= (data.coverCheckAt || 0)) {
                data.coverCheckAt = performance.now() + 2500;
                let safest = null;
                let safestScore = -Infinity;
                const coverChoices = (coverObjects.length ? coverObjects : obstacleMeshes.map(mesh => ({ x: mesh.position.x, z: mesh.position.z, radius: 1.4 })))
                    .slice().sort((a, b) => Math.hypot(a.x - soldier.position.x, a.z - soldier.position.z) - Math.hypot(b.x - soldier.position.x, b.z - soldier.position.z)).slice(0, 8);
                for (const obstacle of coverChoices) {
                    const away = new THREE.Vector3(obstacle.x - data.threat.position.x, 0, obstacle.z - data.threat.position.z);
                    if (away.lengthSq() < 0.001) away.set(1, 0, 0);
                    away.normalize();
                    const candidate = new THREE.Vector3(obstacle.x, 0, obstacle.z).addScaledVector(away, obstacle.radius + 1.0);
                    if (
                        candidate.distanceTo(soldier.position) > 12 ||
                        candidate.distanceTo(data.threat.position) < 4 ||
                        hasClearShot({ position: candidate }, data.threat)
                    ) continue;
                    const path = navigation.findPath(soldier.position, candidate);
                    if (!path || path.length < 2) continue;
                    const reachableCover = path[path.length - 1];
                    if (hasClearShot({ position: reachableCover }, data.threat)) continue;
                    const occupied = soldiers.filter(other =>
                        other !== soldier &&
                        !other.userData.dead &&
                        other.userData.coverTarget &&
                        other.userData.coverTarget.distanceTo(reachableCover) < 1.8
                    ).length;
                    const score = reachableCover.distanceTo(data.threat.position) * 0.15 - path.length * 0.5 - occupied * 4;
                    if (score > safestScore) { safestScore = score; safest = reachableCover; }
                }
                if (safest) {
                    data.coverResumeTarget = data.target ? data.target.clone() : bases[enemyTeam].clone();
                    data.target = safest;
                    data.coverTarget = safest.clone();
                    data.enemyTarget = null;
                    data.aiState = 'seeking-cover';
                } else {
                    data.aiState = 'engaging';
                }
            } else if (!manualOrderActive && !data.threat) {
                if (data.aiState !== 'seeking-cover' && data.aiState !== 'in-cover') data.aiState = 'advancing';
                if (!data.target && data.aiState !== 'seeking-cover' && data.aiState !== 'in-cover') {
                    const home = bases[data.team];
                    const enemy = bases[enemyTeam];
                    const nearbyThreat = soldiers.filter(other => !other.userData.dead && other.userData.team === enemyTeam && other.position.distanceTo(home) < 14).length > 0;
                    const advanceDirection = data.team === 'blue' ? 1 : -1;
                    const rankOffset = -advanceDirection * data.teamRank * 2.6;
                    const formationOffset = new THREE.Vector3(rankOffset, 0, data.teamLane);
                    const middle = new THREE.Vector3(rankOffset, 0, data.teamLane);
                    const objective = nearbyThreat
                        ? home.clone().add(formationOffset)
                        : Math.abs(soldier.position.x) > 3
                            ? middle
                            : enemy.clone().add(formationOffset);
                    data.target = objective;
                }
            }

            if (
                data.threat &&
                data.teamRank > 0 &&
                !data.enemyTarget &&
                !manualOrderActive &&
                data.aiState !== 'seeking-cover' &&
                data.aiState !== 'in-cover' &&
                performance.now() >= (data.supportMoveAt || 0)
            ) {
                data.supportMoveAt = performance.now() + 1200;
                const advanceDirection = data.team === 'blue' ? 1 : -1;
                const flank = data.teamSlot % 2 === 0 ? -1 : 1;
                const frontAnchor = soldiers
                    .filter(other => !other.userData.dead && other.userData.team === data.team && other.userData.teamRank === 0)
                    .sort((a, b) => a.position.distanceToSquared(data.threat.position) - b.position.distanceToSquared(data.threat.position))[0];
                const supportOrigin = frontAnchor ? frontAnchor.position : soldier.position;
                data.target = supportOrigin.clone().add(new THREE.Vector3(-advanceDirection * 2.8, 0, flank * 3.2));
                data.aiState = 'repositioning';
            }

            if (
                data.aiState === 'in-cover' &&
                (!data.threat || !data.enemyTarget) &&
                performance.now() >= (data.coverHoldUntil || 0)
            ) {
                data.aiState = 'advancing';
                data.target = data.coverResumeTarget || bases[enemyTeam].clone();
                data.coverTarget = null;
                data.coverResumeTarget = null;
                data.coverCheckAt = performance.now() + 5000;
            }

            let target = data.enemyTarget;
            const validTarget = target && !target.userData.dead &&
                target.userData.team === enemyTeam &&
                soldier.position.distanceTo(target.position) <= ATTACK_RANGE &&
                hasClearShot(soldier, target);
            if (!validTarget) {
                target = soldiers.filter(other =>
                    !other.userData.dead &&
                    other.userData.team === enemyTeam &&
                    soldier.position.distanceTo(other.position) <= ATTACK_RANGE &&
                    hasClearShot(soldier, other)
                )
                    .sort((a, b) => soldier.position.distanceToSquared(a.position) - soldier.position.distanceToSquared(b.position))[0];
                data.enemyTarget = target || null;
                target = data.enemyTarget;
            }
            if (!target) {
                data.enemyTarget = null;
                data.aimTarget = null;
                data.aimTime = 0;
                continue;
            }

            if (data.aimTarget !== target) {
                data.aimTarget = target;
                data.aimTime = 0;
            }
            data.aimTime = data.moving
                ? Math.max(0, data.aimTime - delta * 2)
                : data.aimTime + delta;

            // Una squadra che ha appena raggiunto un riparo resta lì finché la minaccia
            // è presente; da lì ingaggia solo se ha visuale libera.
            const dx = target.position.x - soldier.position.x;
            const dz = target.position.z - soldier.position.z;
            soldier.rotation.y = Math.atan2(dx, dz);
            if (data.fireCooldown > 0) continue;
            data.fireCooldown = 0.8;
            const shot = fire(soldier, target);
            data.recoil = 1;
            if (shot.hit) {
                const victim = target.userData;
                victim.hitReaction = 0.18;
                victim.health = Math.max(0, victim.health - shot.damage);
                victim.healthBar.scale.x = victim.health / victim.maxHealth;
                victim.healthBar.position.x = -(1 - victim.health / victim.maxHealth) * 0.425;
                if (victim.health === 0) {
                    victim.dead = true;
                    victim.corpse = true;
                    victim.target = null;
                    victim.enemyTarget = null;
                    victim.selected = false;
                    victim.ring.visible = false;
                    victim.healthBackground.visible = false;
                    victim.healthBar.visible = false;
                    victim.fallStartY = target.position.y;
                    victim.fallStartRotation = target.rotation.z;
                    victim.fallProgress = 0;
                    for (const mesh of victim.corpseBlockers) shotBlockers.push(mesh);
                    navigation.addObstacle({
                        x: target.position.x,
                        z: target.position.z,
                        radius: 1
                    });
                    for (const other of soldiers) {
                        if (other.userData.dead) continue;
                        other.userData.path = null;
                        other.userData.pathTarget = null;
                    }
                }
            }
        }
    }

    function update(delta) {
        updateAnimations(delta);
        if (winner) return;
        let blueAlive = soldiers.some(s => !s.userData.dead && s.userData.team === 'blue');
        let redAlive = soldiers.some(s => !s.userData.dead && s.userData.team === 'red');
        if (!blueAlive || !redAlive) {
            finishMatch(!blueAlive && !redAlive ? 'draw' : blueAlive ? 'blue' : 'red', 'elimination');
            return;
        }

        updateCombat(delta);
        blueAlive = soldiers.some(s => !s.userData.dead && s.userData.team === 'blue');
        redAlive = soldiers.some(s => !s.userData.dead && s.userData.team === 'red');
        if (!blueAlive || !redAlive) {
            finishMatch(!blueAlive && !redAlive ? 'draw' : blueAlive ? 'blue' : 'red', 'elimination');
            return;
        }

        const capturedBy = [];
        for (const baseOwner of ['blue', 'red']) {
            const attackingTeam = baseOwner === 'blue' ? 'red' : 'blue';
            const defenders = soldiers.filter(s => !s.userData.dead && s.userData.team === baseOwner && s.position.distanceTo(bases[baseOwner]) < BASE_RADIUS).length;
            const attackers = soldiers.filter(s => !s.userData.dead && s.userData.team === attackingTeam && s.position.distanceTo(bases[baseOwner]) < BASE_RADIUS).length;
            if (attackers > 0 && defenders === 0) baseProgress[baseOwner] = Math.min(100, baseProgress[baseOwner] + delta * attackers * 5);
            else if (defenders > 0) baseProgress[baseOwner] = Math.max(0, baseProgress[baseOwner] - delta * 4);
            else baseProgress[baseOwner] = Math.max(0, baseProgress[baseOwner] - delta * 1.5);
            if (baseProgress[baseOwner] >= 100) capturedBy.push(attackingTeam);
        }
        const status = document.getElementById('game-status');
        if (status) status.textContent = `BASE NEMICA ${Math.floor(baseProgress.red)}% | BASE ALLEATA ${Math.floor(baseProgress.blue)}%`;
        if (capturedBy.length > 1) finishMatch('draw');
        else if (capturedBy.length === 1) finishMatch(capturedBy[0]);

        for (let i = projectiles.length - 1; i >= 0; i--) {
            projectiles[i].life -= delta;
            if (projectiles[i].life <= 0) {
                scene.remove(projectiles[i].mesh);
                projectiles[i].mesh.geometry.dispose();
                projectiles[i].mesh.material.dispose();
                projectiles.splice(i, 1);
            }
        }
        if (winner) return;

        const proposals = [];
        const progressChecks = [];
        const startPositions = soldiers.map(soldier => soldier.position.clone());

        for (let index = 0; index < soldiers.length; index++) {

            const soldier = soldiers[index];
            const data = soldier.userData;

            if (data.dead) {
                proposals.push(null);
                continue;
            }

            if (!data.target) {
                proposals.push(null);
                continue;
            }

            // Hold position while firing so advancing units do not push into the enemy line.
            if (
                data.aiState !== 'seeking-cover' &&
                data.enemyTarget &&
                !data.enemyTarget.userData.dead &&
                data.enemyTarget.userData.team !== data.team &&
                soldier.position.distanceTo(data.enemyTarget.position) <= ATTACK_RANGE &&
                hasClearShot(soldier, data.enemyTarget)
            ) {
                proposals.push(null);
                continue;
            }

            // Inizializziamo un lato di aggiramento stabile
            if (data.avoidanceSide === undefined) {
                data.avoidanceSide = index % 2 === 0 ? 1 : -1;
            }

            // Aggiornamento percorso
            if (
                !data.pathTarget ||
                data.pathTarget.distanceToSquared(data.target) > 0.01
            ) {

                data.pathTarget = data.target.clone();

                data.path = navigation.findPath(
                    soldier.position,
                    data.target
                );
            }

            if (!data.path || data.path.length === 0) {

                data.target = null;
                data.pathTarget = null;

                proposals.push(null);
                continue;
            }

            // Salta i waypoint già raggiunti
            while (data.path.length > 0) {

                const waypoint = data.path[0];

                const distance = Math.hypot(
                    waypoint.x - soldier.position.x,
                    waypoint.z - soldier.position.z
                );

                if (distance < 0.2) {
                    data.path.shift();
                } else {
                    break;
                }
            }

            if (data.path.length === 0) {

                data.target = null;
                data.pathTarget = null;

                proposals.push(null);
                continue;
            }

            const waypoint = data.path[0];
            const waypointDistance = Math.hypot(
                waypoint.x - soldier.position.x,
                waypoint.z - soldier.position.z
            );
            progressChecks.push({ soldier, waypoint, distance: waypointDistance });

            const desired = new THREE.Vector3(
                waypoint.x - soldier.position.x,
                0,
                waypoint.z - soldier.position.z
            ).normalize();

            // Calcola una forza di separazione, poi prova solo passi nella griglia libera.
            const separation = new THREE.Vector3();
            for (const other of soldiers) {
                if (other === soldier || (other.userData.dead && !other.userData.corpse)) continue;
                const away = new THREE.Vector3(
                    soldier.position.x - other.position.x,
                    0,
                    soldier.position.z - other.position.z
                );
                const distance = away.length();
                const separationRadius = 1.8;
                if (distance < separationRadius) {
                    if (distance <= 0.001) {
                        const angle = (index * 2.399 + soldiers.indexOf(other) * 4.1);
                        away.set(Math.cos(angle), 0, Math.sin(angle));
                    }
                    const strength = (separationRadius - Math.max(distance, 0.05)) / separationRadius;
                    separation.addScaledVector(away.normalize(), strength);
                }
            }
            const corpseNearby = soldiers.some(other =>
                other.userData.corpse &&
                Math.hypot(soldier.position.x - other.position.x, soldier.position.z - other.position.z) < 1.6
            );
            const stepScale = corpseNearby ? 0.55 : 1;
            const candidates = [0, 25, -25, 45, -45, 70, -70, 100, -100, 140, -140, 180];
            let bestDirection = null;
            let bestScore = -Infinity;
            for (const angleDegrees of candidates) {
                const direction = desired.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(angleDegrees));
                const nextX = soldier.position.x + direction.x * data.speed * delta * stepScale;
                const nextZ = soldier.position.z + direction.z * data.speed * delta * stepScale;
                if (!navigation.isWalkablePosition(nextX, nextZ)) continue;
                let crowdPenalty = 0;
                for (let otherIndex = 0; otherIndex < soldiers.length; otherIndex++) {
                    const other = soldiers[otherIndex];
                    if (other === soldier || (other.userData.dead && !other.userData.corpse)) continue;
                    const currentDistance = Math.hypot(soldier.position.x - other.position.x, soldier.position.z - other.position.z);
                    const otherProposal = proposals[otherIndex];
                    const otherNextX = other.position.x + (otherProposal ? otherProposal.direction.x * other.userData.speed * delta * otherProposal.stepScale : 0);
                    const otherNextZ = other.position.z + (otherProposal ? otherProposal.direction.z * other.userData.speed * delta * otherProposal.stepScale : 0);
                    const nextDistance = Math.hypot(nextX - otherNextX, nextZ - otherNextZ);
                    const clearance = other.userData.corpse ? 1.1 : 1.05;
                    if (nextDistance < clearance && nextDistance < currentDistance - 0.001) crowdPenalty += clearance - nextDistance;
                    if (other.userData.corpse) {
                        const lookAhead = Math.min(1.2, data.speed * 0.5);
                        const projectedX = soldier.position.x + direction.x * (stepScale * lookAhead);
                        const projectedZ = soldier.position.z + direction.z * (stepScale * lookAhead);
                        const projectedDistance = Math.hypot(projectedX - other.position.x, projectedZ - other.position.z);
                        crowdPenalty += Math.max(0, 1.55 - projectedDistance) * 4;
                    }
                }
                const advance = direction.dot(desired);
                const spacing = separation.lengthSq() > 0.001 ? direction.dot(separation.clone().normalize()) : 0;
                const escapeBias = data.escapeDirection && performance.now() < data.escapeUntil
                    ? direction.dot(data.escapeDirection) * 2.5
                    : 0;
                const score = advance * 2.8 + spacing * 1.25 + escapeBias - crowdPenalty * 6 - Math.abs(angleDegrees) * 0.002;
                if (score > bestScore) {
                    bestScore = score;
                    bestDirection = direction;
                }
            }
            if (!bestDirection) {
                const escape = navigation.nearestWalkablePosition(soldier.position.x, soldier.position.z);
                if (escape && soldier.position.distanceTo(escape) < 3) {
                    soldier.position.x = escape.x;
                    soldier.position.z = escape.z;
                    data.pathTarget = null;
                }
                proposals.push(null);
                continue;
            }

            proposals.push({
                soldier,
                direction: bestDirection,
                stepScale
            });
        }

        // Applichiamo i movimenti
        for (const proposal of proposals) {

            if (!proposal) continue;

            const { soldier, direction } = proposal;

            const movement = soldier.userData.speed * delta * proposal.stepScale;

            soldier.position.addScaledVector(
                direction,
                movement
            );

            soldier.rotation.y = Math.atan2(
                direction.x,
                direction.z
            );
        }

        // Move only the units that are advancing; an engaged soldier keeps its firing position.
        for (let pass = 0; pass < 2; pass++) {
            for (let i = 0; i < soldiers.length; i++) {
                const a = soldiers[i];
                if (a.userData.dead && !a.userData.corpse) continue;
                for (let j = i + 1; j < soldiers.length; j++) {
                    const b = soldiers[j];
                    if (b.userData.dead && !b.userData.corpse) continue;
                    if (a.userData.corpse && b.userData.corpse) continue;
                    const movingA = Boolean(proposals[i]);
                    const movingB = Boolean(proposals[j]);
                    const dx = b.position.x - a.position.x;
                    const dz = b.position.z - a.position.z;
                    const distance = Math.hypot(dx, dz);
                    const minimumDistance = movingA || movingB ? 1.05 : COLLISION_DISTANCE;
                    if (distance < minimumDistance) {
                        const angle = (i * 2.399 + j) * 0.5;
                        const nx = distance > 0.001 ? dx / distance : Math.cos(angle);
                        const nz = distance > 0.001 ? dz / distance : Math.sin(angle);
                        const push = minimumDistance - distance;
                        let pushA = movingA ? (movingB ? push * 0.5 : push) : 0;
                        let pushB = movingB ? (movingA ? push * 0.5 : push) : 0;
                        if (!movingA && !movingB) {
                            if (a.userData.corpse) pushB = push;
                            else if (b.userData.corpse) pushA = push;
                            else {
                                pushA = push * 0.5;
                                pushB = push * 0.5;
                            }
                        }
                        const ax = a.position.x - nx * pushA;
                        const az = a.position.z - nz * pushA;
                        const bx = b.position.x + nx * pushB;
                        const bz = b.position.z + nz * pushB;
                        if (pushA && navigation.isWalkablePosition(ax, az)) {
                            a.position.x = ax;
                            a.position.z = az;
                        }
                        if (pushB && navigation.isWalkablePosition(bx, bz)) {
                            b.position.x = bx;
                            b.position.z = bz;
                        }
                    }
                }
            }
        }

        for (const check of progressChecks) {
            const { soldier, waypoint, distance } = check;
            const data = soldier.userData;
            const currentDistance = Math.hypot(
                waypoint.x - soldier.position.x,
                waypoint.z - soldier.position.z
            );
            if (distance - currentDistance < 0.015) {
                data.stuckTime = (data.stuckTime || 0) + delta;
                if (data.stuckTime >= 0.75) {
                    data.avoidanceSide = -(data.avoidanceSide || 1);
                    data.escapeDirection = new THREE.Vector3(
                        waypoint.x - soldier.position.x,
                        0,
                        waypoint.z - soldier.position.z
                    ).normalize().applyAxisAngle(
                        new THREE.Vector3(0, 1, 0),
                        data.avoidanceSide * Math.PI / 2
                    );
                    data.escapeUntil = performance.now() + 1000;
                    data.stuckTime = 0;
                }
            } else {
                data.stuckTime = 0;
            }
        }

        for (let index = 0; index < soldiers.length; index++) {
            const soldier = soldiers[index];
            soldier.userData.moving = !soldier.userData.dead &&
                startPositions[index].distanceTo(soldier.position) > 0.005;
        }
    }

    function issueManualOrder(selected, destination) {
        for (const soldier of selected) {
            if (soldier.userData.dead) continue;
            soldier.userData.target = destination.clone();
            soldier.userData.enemyTarget = null;
            soldier.userData.aimTarget = null;
            soldier.userData.aimTime = 0;
            soldier.userData.manualOrderUntil = performance.now() + 8000;
        }
    }

    return { update, issueManualOrder };
}

