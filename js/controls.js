
import * as THREE from 'three';

export function createControls(
    renderer,
    camera,
    ground,
    soldiers,
    movement,
    cameraSystem
) {

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const selected = [];

    let formation = 'line';

    const counter = document.getElementById('selected-count');
    const coordinates = document.getElementById('game-coordinates');
    const formationName = document.getElementById('formation-name');
    let leftDrag = null;

    renderer.domElement.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        leftDrag = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
    });
    window.addEventListener('pointermove', event => {
        if (!leftDrag) return;
        const total = Math.hypot(event.clientX - leftDrag.x, event.clientY - leftDrag.y);
        if (total > 5) leftDrag.moved = true;
        if (leftDrag.moved) cameraSystem.orbit(event.clientX - leftDrag.lastX, event.clientY - leftDrag.lastY);
        leftDrag.lastX = event.clientX;
        leftDrag.lastY = event.clientY;
    });
    window.addEventListener('pointerup', () => { leftDrag = null; });

    // ==================================
    // MOUSE
    // ==================================

    function updateMouse(event) {

        const rect = renderer.domElement.getBoundingClientRect();

        mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        raycaster.setFromCamera(mouse, camera);
    }

    // ==================================
    // SELEZIONE
    // ==================================

    function updateCounter() {
        counter.textContent = selected.length;
    }

    function clearSelection() {

        selected.forEach(soldier => {

            soldier.userData.selected = false;
            soldier.userData.ring.visible = false;

        });

        selected.length = 0;

        updateCounter();
    }

    // ==================================
    // CAMBIO FORMAZIONE
    // ==================================

    function setFormation(value) {

        formation = value;

        const names = {
            line: 'LINEA',
            column: 'COLONNA',
            wedge: 'CUNEO'
        };

        formationName.textContent = names[value];

        console.log('Formazione attiva:', names[value]);
    }

    window.addEventListener('keydown', event => {

        if (event.repeat) return;

        if (event.key === '1') setFormation('line');
        if (event.key === '2') setFormation('column');
        if (event.key === '3') setFormation('wedge');

    });

    // ==================================
    // GENERAZIONE POSIZIONI
    // ==================================

    function getFormationOffset(index, total, spacing) {

        if (formation === 'line') {

            return {
                lateral: (index - (total - 1) / 2) * spacing,
                backward: 0
            };
        }

        if (formation === 'column') {

            return {
                lateral: 0,
                backward: index * spacing
            };
        }

        // Cuneo
        if (index === 0) {

            return {
                lateral: 0,
                backward: 0
            };
        }

        const rank = Math.ceil(index / 2);

        const side = index % 2 === 1 ? -1 : 1;

        return {
            lateral: side * rank * spacing,
            backward: rank * spacing
        };
    }

    // ==================================
    // ASSEGNAZIONE ORDINI
    // ==================================

    
    function issueMoveOrder(destination) {

        if (selected.length === 0) return;

        const center = new THREE.Vector3();

        selected.forEach(soldier => {
            center.add(soldier.position);
        });

        center.divideScalar(selected.length);

        const forward = new THREE.Vector3(
            destination.x - center.x,
            0,
            destination.z - center.z
        );

        if (forward.lengthSq() < 0.001) {
            forward.set(0, 0, 1);
        }

        forward.normalize();

        const right = new THREE.Vector3(
            forward.z,
            0,
            -forward.x
        );

        const spacing = 2.0;

        // Creiamo tutte le posizioni della formazione
        const slots = selected.map((soldier, index) => {

            const offset = getFormationOffset(
                index,
                selected.length,
                spacing
            );

            const target = destination.clone();

            target.addScaledVector(right, offset.lateral);
            target.addScaledVector(forward, -offset.backward);

            return {
                target,
                assigned: false
            };
        });

        // Creiamo tutte le possibili associazioni
        // soldato -> posizione
        const assignments = [];

        selected.forEach((soldier, soldierIndex) => {

            slots.forEach((slot, slotIndex) => {

                const distance =
                    soldier.position.distanceToSquared(slot.target);

                assignments.push({
                    soldier,
                    soldierIndex,
                    slotIndex,
                    distance
                });
            });
        });

        // Prima assegniamo le combinazioni più vicine
        assignments.sort((a, b) => a.distance - b.distance);

        const assignedSoldiers = new Set();

        for (const assignment of assignments) {

            if (assignedSoldiers.has(assignment.soldierIndex)) {
                continue;
            }

            if (slots[assignment.slotIndex].assigned) {
                continue;
            }

            movement.issueManualOrder([assignment.soldier], slots[assignment.slotIndex].target);

            assignedSoldiers.add(assignment.soldierIndex);

            slots[assignment.slotIndex].assigned = true;
        }
    }


    // ==================================
    // CLICK SINISTRO
    // ==================================

    renderer.domElement.addEventListener('pointerup', event => {

        if (event.button !== 0) return;
        const dragged = leftDrag?.moved;
        leftDrag = null;
        if (dragged) return;

        updateMouse(event);

        const meshes = soldiers.flatMap(soldier =>
            soldier.children.filter(child => child.isMesh)
        );

        const hits = raycaster.intersectObjects(meshes, false);

        if (hits.length > 0) {

            const soldier = hits[0].object.userData.soldier;

            if (!soldier || soldier.userData.dead || soldier.userData.team !== 'blue') return;

            if (!event.shiftKey) {
                clearSelection();
            }

            if (!soldier.userData.selected) {

                soldier.userData.selected = true;
                soldier.userData.ring.visible = true;

                selected.push(soldier);

            } else if (event.shiftKey) {

                soldier.userData.selected = false;
                soldier.userData.ring.visible = false;

                selected.splice(selected.indexOf(soldier), 1);
            }

            updateCounter();

        } else if (!event.shiftKey) {

            clearSelection();
        }
    });

    // ==================================
    // CLICK DESTRO
    // ==================================

    renderer.domElement.addEventListener('contextmenu', event => {

        event.preventDefault();

        if (selected.length === 0) return;

        updateMouse(event);

        const hits = raycaster.intersectObject(ground);

        if (!hits.length) return;

        const destination = hits[0].point;

        coordinates.textContent =
            `X: ${destination.x.toFixed(1)} | Z: ${destination.z.toFixed(1)}`;

        issueMoveOrder(destination);

    });

    return {
        selected,
        clearSelection,
        setFormation,
        issueMoveOrder
    };
}
