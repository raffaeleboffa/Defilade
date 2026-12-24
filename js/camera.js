import * as THREE from 'three';

export function createCamera(aspect) {
    const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 400);
    const target = new THREE.Vector3();
    let zoom = 38, yaw = 0, pitch = THREE.MathUtils.degToRad(52);

    function apply() {
        const h = Math.cos(pitch) * zoom;
        camera.position.set(
            target.x + Math.sin(yaw) * h,
            target.y + Math.sin(pitch) * zoom,
            target.z + Math.cos(yaw) * h
        );
        camera.lookAt(target);
    }

    function pan(x, z) {
        target.x += Math.cos(yaw) * x - Math.sin(yaw) * z;
        target.z -= Math.sin(yaw) * x + Math.cos(yaw) * z;
        target.x = THREE.MathUtils.clamp(target.x, -48, 48);
        target.z = THREE.MathUtils.clamp(target.z, -48, 48);
        apply();
    }

    function orbit(dx, dy) {
        yaw -= dx * 0.006;
        pitch = THREE.MathUtils.clamp(pitch + dy * 0.004,
            THREE.MathUtils.degToRad(28), THREE.MathUtils.degToRad(75));
        apply();
    }

    const rotate = step => { yaw += step; apply(); };
    const zoomBy = delta => { zoom = THREE.MathUtils.clamp(zoom * Math.exp(delta * 0.0012), 16, 70); apply(); };
    const resize = a => { camera.aspect = a; camera.updateProjectionMatrix(); };

    apply();
    return { camera, target, pan, orbit, rotate, zoomBy, resize };
}

export function worldToScreen(camera, x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
}
