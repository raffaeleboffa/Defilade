import * as THREE from 'three';
import { issueMove, issueAttack, issueStop, issueHold } from './orders.js';
import { worldToScreen } from './camera.js';

const alive = s => !s.userData.dead && !s.userData.downed;

export function createControls(game, dom) {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const keys = {};
    const sel = game.selection;
    let drag = null, orbit = null;

    function setRay(e) {
        const r = dom.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, game.camera);
    }

    function groundAt(e) {
        setRay(e);
        const h = ray.intersectObject(game.ground)[0];
        return h ? h.point : null;
    }

    function enemyAt(e) {
        setRay(e);
        const list = game.soldiers.filter(s => alive(s) && s.userData.team === 'red');
        const h = ray.intersectObjects(list, true)[0];
        return h ? h.object.userData.owner : null;
    }

    function setSelection(units, add) {
        if (!add) {
            for (const s of sel) s.userData.selected = false;
            sel.length = 0;
        }
        for (const s of units) {
            if (!s.userData.selected) {
                s.userData.selected = true;
                sel.push(s);
            }
        }
    }

    function toggle(unit) {
        const d = unit.userData;
        if (d.selected) {
            d.selected = false;
            sel.splice(sel.indexOf(unit), 1);
        } else {
            d.selected = true;
            sel.push(unit);
        }
    }

    function allyAtScreen(x, y) {
        let best = null, bestDist = 26;
        for (const s of game.soldiers) {
            if (s.userData.team !== 'blue' || !alive(s)) continue;
            const p = worldToScreen(game.camera, s.position.x, 0.9, s.position.z);
            const dd = Math.hypot(p.x - x, p.y - y);
            if (dd < bestDist) { bestDist = dd; best = s; }
        }
        return best;
    }

    function finishDrag(e) {
        const shift = e.shiftKey;
        if (drag.active) {
            const x0 = Math.min(drag.x0, e.clientX), x1 = Math.max(drag.x0, e.clientX);
            const y0 = Math.min(drag.y0, e.clientY), y1 = Math.max(drag.y0, e.clientY);
            const inside = game.soldiers.filter(s => {
                if (s.userData.team !== 'blue' || !alive(s)) return false;
                const p = worldToScreen(game.camera, s.position.x, 0.9, s.position.z);
                return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
            });
            setSelection(inside, shift);
        } else {
            const hit = allyAtScreen(e.clientX, e.clientY);
            if (hit) {
                if (shift) toggle(hit);
                else setSelection([hit], false);
            } else if (!shift) {
                setSelection([], false);
            }
        }
    }

    function commandAt(e) {
        const units = sel.filter(alive);
        if (!units.length) return;
        const enemy = enemyAt(e);
        if (enemy) { issueAttack(game, units, enemy); return; }
        const p = groundAt(e);
        if (p) issueMove(game, units, p, game.formation);
    }

    dom.addEventListener('contextmenu', e => e.preventDefault());

    dom.addEventListener('wheel', e => {
        e.preventDefault();
        game.cam.zoomBy(e.deltaY);
    }, { passive: false });

    dom.addEventListener('pointerdown', e => {
        if (e.button === 0) drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, active: false };
        if (e.button === 1) { orbit = { x: e.clientX, y: e.clientY }; e.preventDefault(); }
    });

    window.addEventListener('pointermove', e => {
        if (drag) {
            drag.x1 = e.clientX;
            drag.y1 = e.clientY;
            if (Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) > 6) drag.active = true;
        }
        game.dragBox = drag && drag.active
            ? { x0: drag.x0, y0: drag.y0, x1: drag.x1, y1: drag.y1 }
            : null;
        if (orbit) {
            game.cam.orbit(e.clientX - orbit.x, e.clientY - orbit.y);
            orbit.x = e.clientX;
            orbit.y = e.clientY;
        }
        const g = groundAt(e);
        if (g) game.hud.setCoords(`X: ${g.x.toFixed(1)} | Z: ${g.z.toFixed(1)}`);
    });

    window.addEventListener('pointerup', e => {
        if (e.button === 0 && drag) {
            finishDrag(e);
            drag = null;
            game.dragBox = null;
        }
        if (e.button === 1) orbit = null;
        if (e.button === 2) commandAt(e);
    });

    window.addEventListener('keydown', e => {
        const k = e.key.toLowerCase();
        keys[k] = true;
        if (e.repeat) return;
        const units = sel.filter(alive);
        if (k === '1') game.formation = 'line';
        if (k === '2') game.formation = 'column';
        if (k === '3') game.formation = 'wedge';
        if (k === 'x') issueStop(game, units);
        if (k === 'h') issueHold(game, units);
        if (k === 'g') {
            game.autoAdvance = !game.autoAdvance;
            game.log(`Avanzata automatica ${game.autoAdvance ? 'attivata' : 'disattivata'}.`);
        }
        if (k === 'escape') setSelection([], false);
    });

    window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

    function update(dt) {
        const v = 26 * dt;
        let x = 0, z = 0;
        if (keys.w) z += v;
        if (keys.s) z -= v;
        if (keys.a) x -= v;
        if (keys.d) x += v;
        if (x || z) game.cam.pan(x, z);
        if (keys.q) game.cam.rotate(-1.6 * dt);
        if (keys.e) game.cam.rotate(1.6 * dt);
        const ox = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0), oy = (keys.arrowup ? 1 : 0) - (keys.arrowdown ? 1 : 0);
        if (ox || oy) game.cam.orbit(ox * 250 * dt, oy * 250 * dt);
    }

    function prune() {
        for (let i = sel.length - 1; i >= 0; i--) {
            if (!alive(sel[i])) {
                sel[i].userData.selected = false;
                sel.splice(i, 1);
            }
        }
    }

    return { update, prune };
}
