import * as THREE from 'three';

export function createCamera() {
    const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 260);
    const target = new THREE.Vector3();
    let zoom = 36;
    let yaw = 0;
    let pitch = THREE.MathUtils.degToRad(50);

    function update() {
        const horizontal = Math.cos(pitch) * zoom;
        camera.position.set(
            target.x + Math.sin(yaw) * horizontal,
            target.y + Math.sin(pitch) * zoom,
            target.z + Math.cos(yaw) * horizontal
        );
        camera.lookAt(target);
    }

    // x is screen-right; z is screen-forward. WASD never changes the view angle.
    function move(x, z) {
        target.x += Math.cos(yaw) * x - Math.sin(yaw) * z;
        target.z -= Math.sin(yaw) * x + Math.cos(yaw) * z;
        target.x = THREE.MathUtils.clamp(target.x, -45, 45);
        target.z = THREE.MathUtils.clamp(target.z, -45, 45);
        update();
    }

    function orbit(dx, dy) {
        yaw -= dx * 0.006;
        pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(72));
        update();
    }

    function changeZoom(delta) {
        zoom = THREE.MathUtils.clamp(zoom * Math.exp(delta * 0.0015), 16, 62);
        update();
    }

    update();
    return { camera, move, orbit, changeZoom, target };
}
