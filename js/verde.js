import * as THREE from 'three';
// ciuffo d'erba: poche lame sottili e inclinate
export function ciuffo() {
    const v = [];
    for (let i = 0; i < 5; i++) {
        const a = i * 2.4, x = Math.cos(a) * 0.12, z = Math.sin(a) * 0.12, h = 0.25 + (i % 3) * 0.1;
        v.push(x - 0.02, -0.2, z, x + 0.02, -0.2, z, x * 2.2, h - 0.2, z * 2.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
}
// chioma irregolare al posto del cono
export function chioma() {
    const g = new THREE.IcosahedronGeometry(1.7, 2), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        v.multiplyScalar(1 + 0.28 * Math.sin(v.x * 4.1) * Math.sin(v.y * 3.7 + 1) * Math.sin(v.z * 4.6 + 2));
        p.setXYZ(i, v.x, v.y * 0.85, v.z);
    }
    g.computeVertexNormals();
    return g;
}
