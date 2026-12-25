import { BASES } from './config.js';

const alive = s => !s.userData.dead && !s.userData.downed;

export function createOfficers(game, tactic) {
    let wait = 3;
    return function update(dt) {
        if ((wait -= dt) > 0) return;
        wait = 5;
        for (const o of game.soldiers) {
            const od = o.userData;
            if (od.role !== 'ufficiale' || !alive(o) || od.possessed || od.busy) continue;
            const near = (u, r) => u.position.distanceTo(o.position) < r;
            const squad = game.soldiers.filter(u => u !== o && alive(u) && u.userData.team === od.team && !u.userData.busy && !u.userData.manual && !(u.userData.assault > game.time) && near(u, 30));
            const foes = game.soldiers.filter(u => alive(u) && u.userData.team !== od.team && near(u, 45));
            const tank = (game.vehicles || []).find(v => v.userData.team !== od.team && v.userData.hp > 0 && near(v, 45));
            if (!squad.length || (!foes.length && !tank) || (od.team === 'blue' && tactic() === 'difesa')) continue;
            const send = (u, x, z) => {
                const point = game.nav.nearestWalkable(x, z);
                if (point) Object.assign(u.userData, { order: { type: 'move', point, auto: true, officer: true }, path: null, goal: null, guard: false });
            };
            const c = o.position.clone().set(0, 0, 0);
            for (const u of foes) c.add(u.position);
            c.divideScalar(foes.length || 1);
            const back = Math.sign(BASES[od.team].x);
            let plan;
            if (tank && squad.some(u => u.userData.role === 'anticarro')) {
                plan = 'Anticarro, sul fianco del carro!';
                for (const u of squad) if (u.userData.role === 'anticarro') send(u, tank.position.x, tank.position.z + (u.userData.id % 2 ? 18 : -18));
            } else if (tank || foes.length > (squad.length + 1) * 1.6) {
                plan = 'Ripiegare e riorganizzarsi!';
                for (const u of squad) send(u, u.position.x + back * 18, u.position.z + (u.userData.id % 5 - 2) * 3);
            } else if (squad.length > foes.length * 1.5) {
                plan = 'Aggirare il nemico, gli altri coprono!';
                squad.forEach((u, i) => { if (i % 2) send(u, c.x, c.z + (i % 4 === 1 ? 16 : -16)); });
            } else {
                plan = 'Avanzare a sbalzi!';
                od.wave = !od.wave;
                squad.forEach((u, i) => { if (i % 2 === (od.wave ? 0 : 1)) send(u, u.position.x + Math.sign(c.x - u.position.x) * 7, u.position.z); });
            }
            od.signal = 1.6;
            if (od.team === 'blue' && od.plan !== plan) game.log('Ufficiale #' + od.id + ': ' + plan);
            od.plan = plan;
        }
    };
}
