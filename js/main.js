import * as THREE from 'three';
import { createCamera } from './camera.js';
import { buildWorld } from './world.js';
import { createNavigation } from './navigation.js';
import { createSoldier, animateSoldier } from './soldier.js';
import { createEffects } from './effects.js';
import { createHUD } from './hud.js';
import { createMatch } from './match.js';
import { createControls } from './controls.js';
import { updateAI } from './ai.js';
import { updateMovement } from './movement.js';
import { TEAM_UNITS, BASES } from './config.js';

const container = document.getElementById('game-container');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa6ae9c);
scene.fog = new THREE.Fog(0xa6ae9c, 120, 240);

scene.add(new THREE.HemisphereLight(0xe8eedb, 0x4a4f3a, 1.6));
const sun = new THREE.DirectionalLight(0xffe2b0, 2.6);
sun.position.set(-20, 45, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 150 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);

const cam = createCamera(innerWidth / innerHeight);
const world = buildWorld(scene);
const nav = createNavigation(world);
const effects = createEffects(scene);

const game = {
    scene, world, nav, effects,
    camera: cam.camera, cam,
    ground: world.ground,
    soldiers: [], selection: [], reserved: new Map(),
    time: 0, formation: 'line', autoAdvance: false, dragBox: null,
    stats: { blue: { kills: 0, lost: 0 }, red: { kills: 0, lost: 0 } },
};

const hud = createHUD(game);
game.hud = hud;
game.log = (text, kind) => hud.log(text, kind);

const match = createMatch(game);
const controls = createControls(game, renderer.domElement);

let id = 0;
function spawn(team) {
    const dir = team === 'blue' ? 1 : -1;
    const base = BASES[team];
    for (let i = 0; i < TEAM_UNITS; i++) {
        const rank = Math.floor(i / 4), col = i % 4;
        const x = base.x - dir * (1.5 + rank * 1.8);
        const z = (col - 1.5) * 1.6;
        const facing = team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
        game.soldiers.push(createSoldier(scene, team, id++, x, z, facing));
    }
}
spawn('blue');
spawn('red');

game.log('Operazione avviata. Seleziona le unità con il click o trascinando.');

let last = performance.now();
function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    controls.update(dt);
    match.update(dt);
    if (match.state.running) {
        for (const s of game.soldiers) updateAI(game, s, dt);
    }
    updateMovement(game, dt);
    for (const s of game.soldiers) animateSoldier(s, dt);
    effects.update(dt);
    controls.prune();
    hud.update(match);
    hud.draw();
    renderer.render(scene, cam.camera);
}
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight);
    cam.resize(innerWidth / innerHeight);
});
