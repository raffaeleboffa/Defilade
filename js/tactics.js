import { BASES } from './config.js';
import { addBox, heightAt } from './world.js';
import { createSoldier } from './soldier.js';
import { damage } from './combat.js';

const alive = s => !s.userData.dead && !s.userData.downed;
const TACTICS = ['assalto', 'aggiramento', 'difesa'];
const COST = { sacchi: 40, infermeria: 120, campo: 200 };

export function createTactics(game) {
    let id = 100, tactic = 0, supplies = 250, think = 0, wave = 150, mouse = null;
    const camps = [], medics = [], bombs = [];

    function spawn(team, x, z) {
        const s = createSoldier(game.scene, team, id++, x, z, team === 'blue' ? Math.PI / 2 : -Math.PI / 2);
        game.soldiers.push(s);
        return s;
    }
    for (let i = 0; i < 12; i++) spawn('blue', BASES.blue.x + 3 + (i % 3) * 2, (i - 6) * 1.6);
    // presidi nemici nelle trincee e alla base
    for (const [x, z] of [[-16, -30], [-16, 30], [31, -24], [31, 24], [66, -15], [66, 15], [78, 0], [90, 0]])
        for (let i = 0; i < 5; i++) {
            const p = game.nav.nearestWalkable(x, z + (i - 2) * 2.5);
            spawn('red', p.x, p.z).userData.home = p;
        }

    function go(s, x, z) {
        const dx = x - s.position.x, dz = z - s.position.z, len = Math.hypot(dx, dz);
        if (len < 3) return;
        const step = Math.min(1, 22 / len);
        const point = game.nav.nearestWalkable(s.position.x + dx * step, s.position.z + dz * step);
        if (point) s.userData.order = { type: 'move', point, auto: true };
    }

    function command() {
        for (const s of game.soldiers) {
            const d = s.userData;
            if (!alive(s) || d.manual) continue;
            const hurtNear = game.soldiers.some(o => o !== s && o.userData.team === d.team && o.userData.downed
                && !o.userData.dead && o.position.distanceTo(s.position) < 20);
            if (d.enemy || hurtNear) { if (d.order?.auto) { d.order = null; d.path = null; } continue; }
            if (d.order) continue;
            const lane = (d.id % 6 - 2.5) * 3;
            if (d.team === 'red') {
                if (d.home) go(s, d.home.x, d.home.z);
                else go(s, BASES.blue.x, lane / 3);
            } else if (TACTICS[tactic] === 'difesa') go(s, -62, lane * 3);
            else if (TACTICS[tactic] === 'aggiramento' && s.position.x < 55) {
                go(s, Math.min(60, s.position.x + 25), (d.id % 2 ? 65 : -65) + lane);
            } else go(s, BASES.red.x, s.position.x < 60 ? lane * 2 : lane / 3);
        }
    }

    function build(kind) {
        const p = mouse;
        const near = p && game.soldiers.some(s => alive(s) && s.userData.team === 'blue' && Math.hypot(s.position.x - p.x, s.position.z - p.z) < 14);
        if (!near) return game.log('Si costruisce solo vicino ai tuoi soldati (punta col mouse).', 'warn');
        if (supplies < COST[kind]) return game.log(`Rifornimenti insufficienti: servono ${COST[kind]}.`, 'warn');
        supplies -= COST[kind];
        if (kind === 'sacchi') addBox(game.world, game.scene, p.x, p.z, 1, 5, 1.1, 'sand');
        else {
            addBox(game.world, game.scene, p.x, p.z, 4, 3, 2, 'tent');
            if (kind === 'campo') camps.push({ x: p.x, z: p.z, t: 30 });
            else {
                medics.push({ x: p.x, z: p.z });
                addBox(game.world, game.scene, p.x, p.z, 1.6, 0.4, 2.1, 'red', false);
            }
        }
        game.log(`Costruito: ${kind}.`, 'good');
    }

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.style.cssText = 'top:80px;left:240px;pointer-events:auto;font-size:11px';
    const info = document.createElement('div');
    panel.append(info);
    const actions = {
        t: ['Cambia tattica (T)', () => { tactic = (tactic + 1) % 3; for (const s of game.soldiers) if (s.userData.order?.auto && s.userData.team === 'blue') s.userData.order = null; }],
        r: ['Torna automatici (R)', () => { for (const s of game.selection) Object.assign(s.userData, { manual: false, order: null, path: null }); }],
        v: ['Sacchi 40 (V)', () => build('sacchi')],
        f: ['Infermeria 120 (F)', () => build('infermeria')],
        c: ['Campo 200 (C)', () => build('campo')],
    };
    // i pulsanti di costruzione usano il centro della visuale
    for (const [key, [text, run]] of Object.entries(actions)) {
        const b = document.createElement('button');
        b.textContent = text;
        b.style.margin = '4px 4px 0 0';
        b.onclick = () => { mouse = game.cam.target.clone(); run(); b.blur(); };
        panel.append(b);
    }
    document.getElementById('ui').append(panel);

    addEventListener('pointermove', e => {
        if (e.target !== game.canvas) return;
        game.ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, game.camera);
        mouse = game.ray.intersectObject(game.ground)[0]?.point ?? null;
    });
    addEventListener('keydown', e => {
        const k = e.key.toLowerCase();
        if (e.repeat) return;
        if (k === 'x') for (const s of game.selection) s.userData.manual = true;
        actions[k]?.[1]();
    });

    return function update(dt) {
        for (const s of game.soldiers) if (s.userData.order && !s.userData.order.auto) s.userData.manual = true;
        supplies += dt * 3;
        if ((think -= dt) <= 0) { think = 1; command(); }
        if ((wave -= dt) <= 0) {
            wave = 120;
            for (let i = 0; i < 7; i++) spawn('red', BASES.red.x - 4, (i - 3) * 2);
            game.log('Contrattacco nemico in arrivo!', 'bad');
        }
        for (const c of camps) if ((c.t -= dt) <= 0) {
            c.t = 30;
            const p = game.nav.nearestWalkable(c.x + 3, c.z);
            if (p && game.soldiers.filter(s => alive(s) && s.userData.team === 'blue').length < 24) spawn('blue', p.x, p.z);
        }
        for (const s of game.soldiers) {
            const d = s.userData;
            if (!alive(s)) continue;
            if (d.team === 'blue' && medics.some(m => Math.hypot(s.position.x - m.x, s.position.z - m.z) < 10))
                d.health = Math.min(100, d.health + dt * 6);
            d.bombCd = (d.bombCd ?? 8) - dt;
            const e = d.enemy;
            if (d.bombCd <= 0 && e && alive(e) && s.position.distanceTo(e.position) < 14) {
                d.bombCd = 18;
                bombs.push({ p: e.position.clone(), t: 1.4, from: s });
            }
        }
        for (let i = bombs.length - 1; i >= 0; i--) {
            const b = bombs[i];
            if ((b.t -= dt) > 0) continue;
            game.effects.puff(b.p.clone().setY(heightAt(b.p.x, b.p.z)), 0x756a55, 24, 1.2, 3);
            for (const s of game.soldiers)
                if (s.userData.team !== b.from.userData.team && s.position.distanceTo(b.p) < 3.5) damage(game, s, 45, b.from);
            bombs.splice(i, 1);
        }
        info.textContent = `Rifornimenti: ${Math.floor(supplies)} | Tattica: ${TACTICS[tactic]}`;
    };
}
