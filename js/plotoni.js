// Plotoni con un comandante; i comandanti si dividono i compiti. Gli ordini arrivano a tutti subito.
import { BASES } from './config.js';

const up = s => !s.userData.dead && !s.userData.downed;
const NAMES = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Eco', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Lima'];
const center = list => list.reduce((c, s) => ({ x: c.x + s.position.x / list.length, z: c.z + s.position.z / list.length }), { x: 0, z: 0 });

export function createPlatoons(game) {
    const teams = { blue: [], red: [] };
    let wait = 2;
    function enlist(team) {
        const fresh = game.soldiers.filter(s => up(s) && s.userData.team === team && s.userData.plotone === undefined)
            .sort((a, b) => a.position.z - b.position.z);
        const list = teams[team];
        for (const s of fresh) {
            let p = list.at(-1);
            if (!p || p.size >= 12) list.push(p = { id: list.length, size: 0, task: '' });
            p.size++; s.userData.plotone = p.id;
        }
    }
    function command(team) {
        const foe = team === 'blue' ? 'red' : 'blue';
        const enemies = game.soldiers.filter(s => up(s) && s.userData.team === foe);
        const active = teams[team].map(p => ({ p, men: game.soldiers.filter(s => up(s) && s.userData.team === team && s.userData.plotone === p.id) }))
            .filter(g => g.men.length);
        active.sort((a, b) => b.men.length - a.men.length);
        active.forEach((g, n) => {
            const { p, men } = g;
            const lead = men.find(s => s.userData.role === 'ufficiale') || men[0];
            const c = center(men);
            // la difesa nemica tiene le sue trincee: attaccano solo i rinforzi
            if (team === 'red' && p.id < 9) return;
            const task = men.length < 5 ? 'riserva' : ['fuoco frontale', 'fianco sinistro', 'fianco destro', 'fuoco frontale', 'riserva'][n % 5];
            const near = [...enemies].sort((a, b) => Math.hypot(a.position.x - c.x, a.position.z - c.z) - Math.hypot(b.position.x - c.x, b.position.z - c.z))[0];
            const goal = { x: near ? near.position.x : BASES[foe].x, z: near ? near.position.z : BASES[foe].z };
            if (task.startsWith('fianco') && Math.abs(goal.x - c.x) > 35) goal.z += task === 'fianco sinistro' ? -45 : 45;
            if (team === 'blue' && task !== p.task) game.log(`Plotone ${NAMES[p.id % 10]} (#${lead.userData.id}): ${task}.`);
            p.task = task;
            if (task === 'riserva') return;
            const dx = goal.x - c.x, dz = goal.z - c.z, l = Math.hypot(dx, dz) || 1, k = Math.min(1, 20 / l);
            men.forEach((s, i) => {
                const d = s.userData;
                if (d.busy || d.manual || d.possessed || d.enemy || d.guard || (d.order && !d.order.auto)) return;
                const lat = (i % 6 - 2.5) * 3, back = Math.floor(i / 6) * 4;
                const point = game.nav.nearestWalkable(c.x + dx * k - dz / l * lat - dx / l * back, c.z + dz * k + dx / l * lat - dz / l * back);
                if (point) Object.assign(d, { order: { type: 'move', point, auto: true }, path: null, goal: null });
            });
        });
    }
    return dt => {
        if ((wait -= dt) > 0) return;
        wait = 8;
        for (const team of ['blue', 'red']) {
            enlist(team);
            if (team === 'red' || game.tactic === 'automatica') command(team);
        }
    };
}
