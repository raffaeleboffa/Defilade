import * as THREE from 'three';
import { heightAt } from './world.js';

export function createCamera(aspect) {
    const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 600);
    const target = new THREE.Vector3(-158, 0, 0);
    let zoom = 28, yaw = -Math.PI / 2, pitch = 0.9;
    const { clamp } = THREE.MathUtils;
    function apply() {
        target.y = heightAt(target.x, target.z);
        const h = Math.cos(pitch) * zoom;
        camera.position.set(target.x + Math.sin(yaw) * h, target.y + Math.sin(pitch) * zoom, target.z + Math.cos(yaw) * h);
        camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.6);
        camera.lookAt(target);
    }
    function pan(x, z) {
        const k = zoom / 38;
        target.x = clamp(target.x + (Math.cos(yaw) * x - Math.sin(yaw) * z) * k, -255, 255);
        target.z = clamp(target.z - (Math.sin(yaw) * x + Math.cos(yaw) * z) * k, -255, 255);
        apply();
    }
    function orbit(dx, dy) { yaw -= dx * 0.006; pitch = clamp(pitch + dy * 0.004, -0.2, 1.55); apply(); }
    const rotate = s => { yaw += s; apply(); };
    const zoomBy = d => { zoom = clamp(zoom * Math.exp(d * 0.0012), 3, 220); apply(); };
    const resize = a => { camera.aspect = a; camera.updateProjectionMatrix(); };
    apply();
    return { camera, target, pan, orbit, rotate, zoomBy, resize };
}

export function worldToScreen(camera, x, y, z) {
    const v = new THREE.Vector3(x, y + heightAt(x, z), z).project(camera);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}
