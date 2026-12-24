
import * as THREE from 'three';

import { createCamera } from './camera.js';
import { createTerrain } from './terrain.js';
import { createSoldiers } from './soldiers.js';
import { createControls } from './controls.js';
import { createNavigation } from './navigation.js';
import { createMovement } from './movement.js';

// ======================================
// INIZIALIZZAZIONE
// ======================================

const container = document.getElementById('game-container');

window.addEventListener('gameover', event => {
    const overlay = document.getElementById('match-result');
    const result = event.detail.winner;
    const elimination = event.detail.reason === 'elimination';
    const draw = result === 'draw';
    const won = result === 'blue';
    document.getElementById('match-title').textContent = draw ? 'PAREGGIO' : won ? 'VITTORIA' : 'SCONFITTA';
    document.getElementById('match-copy').textContent = draw
        ? elimination ? 'Entrambe le squadre sono state eliminate.' : 'Le due basi sono state conquistate nello stesso momento.'
        : won
            ? elimination ? 'La squadra nemica è stata eliminata.' : 'La base nemica è stata conquistata.'
            : elimination ? 'La tua squadra è stata eliminata.' : 'La base alleata è stata conquistata.';
    overlay.hidden = false;
});

document.getElementById('restart-game').addEventListener('click', () => window.location.reload());

const scene = new THREE.Scene();

scene.background = new THREE.Color(0x929b8d);
scene.fog = new THREE.Fog(0x929b8d, 150, 300);

// Telecamera
const cameraSystem = createCamera();
const camera = cameraSystem.camera;

// Rendering
const renderer = new THREE.WebGLRenderer({
    antialias: true
});

renderer.setSize(window.innerWidth, window.innerHeight);

renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 1.5)
);

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

container.appendChild(renderer.domElement);

// ======================================
// ILLUMINAZIONE
// ======================================

const ambient = new THREE.HemisphereLight(
    0xe2e8d8,
    0x4a5140,
    2
);

scene.add(ambient);

const sun = new THREE.DirectionalLight(
    0xffe6bb,
    3
);

sun.position.set(-15, 30, 15);
sun.castShadow = true;

sun.shadow.mapSize.set(1024, 1024);

sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;

scene.add(sun);

// ======================================
// MONDO
// ======================================

const terrain = createTerrain(scene);

const ground = terrain.ground;

const soldiers = createSoldiers(scene);

// ======================================
// NAVIGAZIONE E MOVIMENTO
// ======================================

const navigation = createNavigation(terrain.obstacles);

const movement = createMovement(
    soldiers,
    navigation,
    scene,
    terrain.obstacleMeshes,
    terrain.obstacles
);

// ======================================
// CONTROLLI
// ======================================

createControls(
    renderer,
    camera,
    ground,
    soldiers,
    movement,
    cameraSystem
);

// ======================================
// TELECAMERA
// ======================================

const keys = {};

window.addEventListener('keydown', event => {
    keys[event.key.toLowerCase()] = true;
});

window.addEventListener('keyup', event => {
    keys[event.key.toLowerCase()] = false;
});

renderer.domElement.addEventListener('wheel', event => {

    event.preventDefault();

    cameraSystem.changeZoom(event.deltaY);

}, { passive: false });

// ======================================
// MOVIMENTO TELECAMERA
// ======================================

function updateCamera(delta) {

    const speed = 24 * delta;

    let x = 0;
    let z = 0;

    if (keys['w']) z += speed;
    if (keys['s']) z -= speed;
    if (keys['a']) x -= speed;
    if (keys['d']) x += speed;

    if (x !== 0 || z !== 0) {
        const length = Math.hypot(x, z);
        x /= length;
        z /= length;
        x *= speed;
        z *= speed;
        cameraSystem.move(x, z);
    }
}

// ======================================
// GAME LOOP
// ======================================

const clock = new THREE.Clock();

function animate() {

    requestAnimationFrame(animate);

    const delta = Math.min(clock.getDelta(), 0.05);

    updateCamera(delta);

    movement.update(delta);

    renderer.render(scene, camera);
}

animate();

// ======================================
// RESIZE
// ======================================

window.addEventListener('resize', () => {

    camera.aspect = window.innerWidth / window.innerHeight;

    camera.updateProjectionMatrix();

    renderer.setSize(
        window.innerWidth,
        window.innerHeight
    );
});

console.log('DEFILADE PROTOTYPE - NAVIGATION ENABLED');
