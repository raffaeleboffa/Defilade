import { hasLOS, heightAt } from './world.js';
import { damage } from './combat.js';

export function createPlayer(game) {
    let me = null, yaw = 0, pitch = 0, first = false, ammo = 30, wait = 0, firing = false;
    const keys = {};
    const hud = document.createElement('div');
    hud.style.cssText = 'position:fixed;inset:0;z-index:4;pointer-events:none;display:none;place-items:center;color:#fff;font:bold 13px Arial;text-shadow:0 1px 3px #000';
    hud.innerHTML = '<div style="font-size:26px">+</div><div style="position:absolute;bottom:250px"></div>';
    document.body.append(hud);
    const button = document.createElement('button');
    button.textContent = 'GIOCA COME SOLDATO (P)';
    button.style.cssText = 'position:fixed;top:76px;left:50%;transform:translateX(-50%);z-index:5;padding:8px 14px;background:#c9b57a;border:0;border-radius:4px;font-weight:700;cursor:pointer';
    document.body.append(button);

    function enter() {
        const s = game.selection[0] || game.soldiers.find(u => u.userData.team === 'blue' && !u.userData.downed && !u.userData.busy);
        if (!s || s.userData.downed || s.userData.busy || s.userData.team !== 'blue') return game.log('Seleziona un soldato in piedi.', 'warn');
        me = s; yaw = s.rotation.y; pitch = 0; ammo = 30;
        Object.assign(s.userData, { possessed: true, manual: true, freeAt: Infinity, order: null, path: null, inCover: false });
        hud.style.display = 'grid'; button.style.display = 'none';
        game.canvas.requestPointerLock();
    }
    function leave() {
        if (!me) return;
        const last = me;
        Object.assign(me.userData, { possessed: false, manual: false, crouching: false });
        me = null; firing = false;
        for (const k in keys) keys[k] = false;
        hud.style.display = 'none'; button.style.display = '';
        if (last) { last.userData.fp = false; last.userData.rig.modelBody.traverse(o => o.layers.set(0)); }
        if (document.pointerLockElement) document.exitPointerLock();
        game.cam.pan(0, 0);
    }
    button.onclick = () => { button.blur(); enter(); };
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) leave(); });
    addEventListener('keydown', e => {
        const k = e.key.toLowerCase();
        if (!me) { if (k === 'p') enter(); return; }
        e.stopPropagation(); e.preventDefault();
        keys[k] = true;
        if (k === 'p' || k === 'escape') leave();
        if (k === 'v') first = !first;
        if (k === 'r') { ammo = 30; wait = 1.4; }
    }, true);
    addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; }, true);
    addEventListener('mousemove', e => {
        if (!me) return;
        yaw -= e.movementX * 0.0025;
        pitch = Math.max(-1, Math.min(1, pitch - e.movementY * 0.002));
    });
    for (const type of ['pointerdown', 'pointerup']) addEventListener(type, e => {
        if (!me) return;
        e.stopPropagation();
        if (e.button === 0) firing = type === 'pointerdown';
    }, true);

    function shoot() {
        wait = 0.12; me.userData.recoil = 1;
        if (--ammo <= 0) { ammo = 30; wait = 1.4; }
        const p = me.position, cam = game.camera;
        let hit = null, best = 0.07;
        for (const o of game.soldiers) {
            if (o.userData.team === 'blue' || o.userData.downed) continue;
            const v = o.position.clone().setY(heightAt(o.position.x, o.position.z) + 1.1).project(cam);
            const off = Math.hypot(v.x * cam.aspect, v.y);
            if (v.z < 1 && off < best && p.distanceTo(o.position) < 60
                && hasLOS(game.world, p.x, p.z, me.userData.crouching ? 0.9 : 1.45, o.position.x, o.position.z, 1.2)) { hit = o; best = off; }
        }
        const from = p.clone().setY(1.3);
        const to = hit ? hit.position.clone().setY(1.1)
            : from.clone().set(p.x + Math.sin(yaw) * 40, 1.3 + pitch * 40 + heightAt(p.x, p.z) - heightAt(p.x + Math.sin(yaw) * 40, p.z + Math.cos(yaw) * 40), p.z + Math.cos(yaw) * 40);
        game.effects.tracer(from, to, 0xffd27a);
        if (hit) { game.effects.impact(to, 0x8a2a1e); damage(game, hit, 40 + Math.random() * 30, me); }
    }

    return {
        step(dt) {
            if (!me) return;
            const d = me.userData;
            if (d.downed || d.dead) return leave();
            d.manual = true; d.order = null; d.path = null;
            me.rotation.y = yaw;
            d.crouching = !!keys[' '];
            d.sprint = !!keys.shift && !d.crouching;
            d.speed = d.crouching ? 1.6 : d.sprint ? 6 : 3.5;
            d.fireCd = wait; wait -= dt;
            const f = (keys.w ? 1 : 0) - (keys.s ? 1 : 0), r = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
            const len = Math.hypot(f, r);
            if (len) {
                const speed = d.crouching ? 1.6 : keys.shift ? 6 : 3.5;
                const x = me.position.x + (Math.sin(yaw) * f - Math.cos(yaw) * r) / len * speed * dt;
                const z = me.position.z + (Math.cos(yaw) * f + Math.sin(yaw) * r) / len * speed * dt;
                if (game.nav.walkAt(x, me.position.z)) me.position.x = x;
                if (game.nav.walkAt(me.position.x, z)) me.position.z = z;
                d.moving = true;
            }
            if (firing && wait <= 0) shoot();
        },
        view() {
            if (!me) return;
            me.userData.fp = first;
            me.userData.rig.modelBody.traverse(o => o.layers.set(first ? 1 : 0));
            const fx = Math.sin(yaw), fz = Math.cos(yaw), back = first ? -0.35 : 3.2, side = first ? 0 : 0.8;
            const x = me.position.x - fx * back - fz * side, z = me.position.z - fz * back + fx * side;
            const eye = heightAt(me.position.x, me.position.z) + (me.userData.crouching ? 1.3 : 1.95) + (first ? 0 : 0.4);
            const y = Math.max(eye, heightAt(x, z) + 0.3);
            game.camera.position.set(x, y, z);
            game.camera.lookAt(x + fx * 10, y + pitch * 10, z + fz * 10);
            hud.lastChild.textContent = `Vita ${Math.ceil(me.userData.health)} · Colpi ${ammo} · WASD, Shift corri, Spazio abbassati, R ricarica, V visuale, P esci`;
        },
    };
}
