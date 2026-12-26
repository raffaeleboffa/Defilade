// Comando operativo: sceglie il settore debole, prova piani diversi e impara da quelli falliti.
import { BASES, MAP_SIZE } from './config.js';
import { heightAt, cellOf, cellCenter, inMap } from './world.js';
import { damage } from './combat.js';

const alive = s => !s.userData.dead && !s.userData.downed;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const PLANS = {
    sbalzi: 'assalto a sbalzi con fuoco di copertura',
    fianco: 'aggiramento largo sul fianco',
    artiglieria: 'sbarramento di mortai e assalto',
    fumo: 'cortina fumogena e assalto',
};

export function createStrategy(game) {
    const smoke = new Map(), shells = [], clouds = [];
    const sides = ['blue', 'red'].map(team => ({
        team, op: null, wait: team === 'blue' ? 25 : 80,
        score: { sbalzi: 0, fianco: 0, artiglieria: 0, fumo: 0 },
    }));

    function free(u, team) {
        const d = u.userData;
        return alive(u) && d.team === team && !d.manual && !d.busy && !d.possessed && !d.carry && !d.guard && d.health > 45;
    }

    function start(side) {
        const enemyTeam = side.team === 'blue' ? 'red' : 'blue';
        const enemies = game.soldiers.filter(s => alive(s) && s.userData.team === enemyTeam);
        const squad = game.soldiers.filter(u => free(u, side.team));
        if (squad.length < 10) return;
        const c = { x: 0, z: 0 };
        for (const u of squad) { c.x += u.position.x / squad.length; c.z += u.position.z / squad.length; }

        // settore con meno difensori
        const sectors = [-60, 0, 60].map(z => ({ z, foes: enemies.filter(e => Math.abs(e.position.z - z) < 30) }));
        sectors.sort((a, b) => a.foes.length - b.foes.length || Math.abs(a.z - c.z) - Math.abs(b.z - c.z));
        const sector = sectors[0];
        const front = [...sector.foes].sort((a, b) => dist(a.position, c) - dist(b.position, c))[0];
        const goal = front ? { x: front.position.x, z: front.position.z } : { x: BASES[enemyTeam].x, z: BASES[enemyTeam].z };

        const names = Object.keys(PLANS);
        const plan = names.sort((a, b) => (side.score[b] + Math.random() * 2) - (side.score[a] + Math.random() * 2))[0];
        const units = squad.sort((a, b) => dist(a.position, goal) - dist(b.position, goal)).slice(0, 30);
        const op = { plan, goal, units, t: 0, tick: 0, wave: 0, delay: 0, from: average(units, goal), flank: null };

        if (plan === 'fianco') op.flank = { x: (c.x + goal.x) / 2, z: goal.z + (goal.z > 0 ? -55 : 55) };
        if (plan === 'artiglieria') {
            op.delay = 9;
            for (let i = 0; i < 10; i++)
                shells.push({ t: 1 + i * 0.7, team: side.team, x: goal.x + Math.random() * 16 - 8, z: goal.z + Math.random() * 16 - 8 });
        }
        if (plan === 'fumo') {
            op.delay = 4;
            const dx = c.x - goal.x, dz = c.z - goal.z, l = Math.hypot(dx, dz) || 1;
            for (let k = -2; k <= 2; k++)
                addSmoke(goal.x + dx / l * 14 - dz / l * k * 7, goal.z + dz / l * 14 + dx / l * k * 7);
        }
        side.op = op;
        game.log(side.team === 'blue' ? `Comando: ${PLANS[plan]}.` : 'Attenzione: il nemico prepara un attacco!', side.team === 'blue' ? 'good' : 'warn');
    }

    function average(units, goal) {
        return units.reduce((n, u) => n + dist(u.position, goal), 0) / (units.length || 1);
    }

    function lead(side, op) {
        op.wave++;
        return; // restano mortai e fumo; i movimenti li decidono i plotoni
        const sniperRole = 'cecchino';
        op.units.forEach((u, i) => {
            if (!free(u, side.team)) return;
            const d = u.userData;
            d.assault = game.time + 8;
            // a sbalzi: metà si muove, metà copre
            if (op.plan === 'sbalzi' && i % 2 !== op.wave % 2) { d.order = { type: 'hold' }; d.order.auto = true; d.path = null; return; }
            if (d.role === sniperRole && dist(u.position, op.goal) < 55) { d.order = { type: 'hold', auto: true }; return; }
            if (op.flank && dist(u.position, op.flank) < 18) d.flanked = op;
            const to = op.flank && d.flanked !== op ? op.flank : op.goal;
            const spread = (i % 9 - 4) * 3;
            const len = dist(u.position, to) || 1, k = Math.min(1, 26 / len);
            const p = game.nav.nearestWalkable(u.position.x + (to.x - u.position.x) * k, u.position.z + (to.z + spread - u.position.z) * k);
            if (!p) return;
            Object.assign(d, { order: { type: 'move', point: p, auto: true, officer: true }, path: null, goal: null, inCover: false, coverPoint: null });
            if (d.team === 'red') d.home = p; // consolida il terreno preso
        });
    }

    function finish(side) {
        const op = side.op;
        const left = op.units.filter(alive);
        const gained = (op.from - average(left, op.goal)) / 30;
        const losses = (op.units.length - left.length) / op.units.length;
        side.score[op.plan] = side.score[op.plan] * 0.5 + gained - losses * 4;
        for (const u of op.units) {
            const d = u.userData;
            d.assault = 0;
            if (d.order?.auto) { d.order = null; d.path = null; }
        }
        side.op = null;
        side.wait = 18;
    }

    function addSmoke(x, z) {
        for (let cx = cellOf(x) - 4; cx <= cellOf(x) + 4; cx++)
            for (let cz = cellOf(z) - 4; cz <= cellOf(z) + 4; cz++) {
                if (!inMap(cx, cz) || Math.hypot(cellCenter(cx) - x, cellCenter(cz) - z) > 4) continue;
                const i = cx * MAP_SIZE + cz, old = smoke.get(i);
                smoke.set(i, { h: old ? old.h : game.world.height[i], until: game.time + 24 });
                game.world.height[i] = Math.max(game.world.height[i], heightAt(cellCenter(cx), cellCenter(cz)) + 3.5);
            }
        clouds.push({ x, z, t: 24, next: 0 });
    }

    function explode(s) {
        const p = game.camera.position.clone().set(s.x, heightAt(s.x, s.z), s.z);
        game.effects.puff(p, 0xffa030, 8, 0.4, 2);
        game.effects.puff(p, 0x5b4a34, 28, 1.6, 4);
        for (const u of game.soldiers) {
            const r = dist(u.position, s);
            if (alive(u) && r < 5) {
                damage(game, u, (u.userData.inCover ? 60 : 120) * (1 - r / 6), null);
                u.userData.suppressed = 3;
            }
        }
        game.blast?.(p, s.team);
    }

    return function update(dt) {
        for (const side of sides) {
            const auto = side.team === 'red' || game.tactic === 'automatica';
            const op = side.op;
            if (!op) {
                if ((side.wait -= dt) <= 0) { side.wait = 8; if (auto) start(side); }
                continue;
            }
            op.t += dt;
            if (!auto || op.t > 75 || op.units.filter(alive).length < op.units.length * 0.4) { finish(side); continue; }
            if (op.t > op.delay && (op.tick -= dt) <= 0) { op.tick = 5; lead(side, op); }
        }
        for (let i = shells.length - 1; i >= 0; i--) {
            const s = shells[i];
            if ((s.t -= dt) > 0) continue;
            // niente fuoco sui propri uomini
            if (!game.soldiers.some(u => alive(u) && u.userData.team === s.team && dist(u.position, s) < 9)) explode(s);
            shells.splice(i, 1);
        }
        for (let i = clouds.length - 1; i >= 0; i--) {
            const c = clouds[i];
            if ((c.next -= dt) <= 0) {
                c.next = 0.5;
                game.effects.puff(game.camera.position.clone().set(c.x, heightAt(c.x, c.z) + 0.5, c.z), 0xb9bdb6, 7, 2.2, 6);
            }
            if ((c.t -= dt) <= 0) clouds.splice(i, 1);
        }
        for (const [i, v] of smoke) if (game.time > v.until) { game.world.height[i] = v.h; smoke.delete(i); }
    };
}
