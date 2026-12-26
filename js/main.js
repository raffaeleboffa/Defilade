import './caricamento.js';
import { retarget, crawl } from './anim.js';
import * as THREE from 'three';
import { createPlatoons } from './plotoni.js';
import { createWar2 } from './guerra2.js';
import { createWar } from './guerra.js';
import { createCamera } from './camera.js';
import { buildWorld, heightAt } from './world.js';
import { createNavigation } from './navigation.js';
import { animateSoldier } from './soldier.js';
import { createEffects } from './effects.js';
import { createHUD } from './hud.js';
import { createMatch } from './match.js';
import { createControls } from './controls.js';
import { updateAI } from './ai.js';
import { updateMovement } from './movement.js';
import { createTactics } from './tactics.js';
import { createVehicles } from './vehicles.js';

import { createBrain } from './cervello.js';
import { createLook } from './aspetto.js';
import { createPlayer } from './player.js';
import { createStrategy } from './strategia.js';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('game-container').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const sky = document.createElement('canvas');
sky.width = 2; sky.height = 256;
const sg = sky.getContext('2d'), grad = sg.createLinearGradient(0, 0, 0, 256);
grad.addColorStop(0, '#5f7f9e'); grad.addColorStop(0.55, '#a9b4ac'); grad.addColorStop(1, '#d8c7a0');
sg.fillStyle = grad; sg.fillRect(0, 0, 2, 256);
scene.background = new THREE.CanvasTexture(sky);
scene.background.colorSpace = THREE.SRGBColorSpace;
scene.fog = new THREE.Fog(0xa9b4ac, 200, 480);
scene.add(new THREE.HemisphereLight(0xe8eedb, 0x4a4f3a, 1.5));
const sun = new THREE.DirectionalLight(0xffdca8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 220 });
scene.add(sun, sun.target);

const cam = createCamera(innerWidth / innerHeight);
const world = buildWorld(scene);
const fx = createEffects(scene);
const lift = v => v.clone().setY(v.y + heightAt(v.x, v.z));
const effects = { ...fx, tracer: (a, b, c) => fx.tracer(game.soldiers.find(s => s.userData.muzzle && Math.hypot(s.position.x - a.x, s.position.z - a.z) < 0.3)?.userData.muzzle.clone() || lift(a), lift(b), c), impact: (p, c) => fx.impact(lift(p), c) };

const game = {
    scene, world, nav: createNavigation(world), effects,
    camera: cam.camera, cam, canvas: renderer.domElement, ray: new THREE.Raycaster(),
    ground: world.ground, soldiers: [], selection: [], reserved: new Map(),
    time: 0, formation: 'line', autoAdvance: false, dragBox: null,
    stats: { blue: { kills: 0, lost: 0 }, red: { kills: 0, lost: 0 } },
};
const hud = createHUD(game);
game.hud = hud;
game.log = (text, kind) => hud.log(text, kind);
const match = createMatch(game);
const controls = createControls(game, renderer.domElement);
const tactics = createTactics(game);
const player = createPlayer(game);
const vehicles = createVehicles(game);
const war = createWar(game);
const war2 = createWar2(game);
const strategy = createStrategy(game);
const brain = createBrain(game);
const look = createLook(game);
const platoons = createPlatoons(game);
game.log('Conquista la base nemica. Trincee e alture offrono copertura.');

let last = performance.now();
function frame(now) {
    requestAnimationFrame(frame);
    if (!window.pronto) { last = now; return; }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    game.pathBudget = 8;
    controls.update(dt);
    match.update(dt);
    if (match.state.running) {
        brain.step(dt);
        tactics(dt);
        platoons(dt);
        strategy(dt);
        for (const s of game.soldiers) if (!s.userData.busy && !(s.userData.possessed && !s.userData.downed)) updateAI(game, s, dt);
        vehicles(dt);
        war.step(dt);
        updateMovement(game, dt);
        for (const s of game.soldiers) crawl(game, s, dt);
        player.step(dt);
    }
    for (const s of game.soldiers) { animateSoldier(s, dt); s.position.y = s.userData.carried && s.userData.bedY !== undefined ? s.userData.bedY : heightAt(s.position.x, s.position.z) + (s.userData.jump || 0); }
    effects.update(dt);
    if (Math.random() < dt * 14) {
        const i = Math.floor(Math.random() * 8), x = Math.sin(i * 7.3) * 90, z = Math.cos(i * 4.1) * 110;
        fx.puff(new THREE.Vector3(x, heightAt(x, z) + 1, z), 0x3a3833, 2, 3, 1.5);
    }
    if (Math.random() < dt * 0.5) {
        const x = (Math.random() - 0.5) * 220, z = (Math.random() < 0.5 ? -1 : 1) * (100 + Math.random() * 45);
        fx.puff(new THREE.Vector3(x, heightAt(x, z), z), 0x5b4a34, 30, 1.6, 5);
    }
    controls.prune();
    hud.update(match);
    hud.draw();
    sun.target.position.copy(cam.target);
    sun.position.set(cam.target.x - 30, 80, cam.target.z + 35);
    player.view();
    for (const s of game.soldiers) {
        const close = cam.camera.position.distanceToSquared(s.position) < 2500;
        for (const o of s.userData.rig.small) o.visible = close;
    }
    war.view(dt);
    war2.view(dt);
    look();
    brain.view(dt);
    for (const s of game.soldiers) retarget(s, dt);
    renderer.render(scene, cam.camera);
    for (const s of game.soldiers) s.position.y = 0; // la logica resta sul piano
}
requestAnimationFrame(frame);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.resize(innerWidth / innerHeight); });
