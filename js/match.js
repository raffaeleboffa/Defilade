import { BASES, BASE_RADIUS, CAPTURE_TIME, MATCH_LIMIT, fmtTime } from './config.js';
import { issueStop } from './orders.js';

const TITLES = { blue: 'VITTORIA', red: 'SCONFITTA', draw: 'PAREGGIO' };
const REASONS = {
    base: {
        blue: 'La base nemica è stata conquistata.',
        red: 'La base alleata è stata conquistata.',
        draw: 'Entrambe le basi sono cadute nello stesso istante.',
    },
    elimination: {
        blue: 'La squadra nemica è stata annientata.',
        red: 'La tua squadra è stata annientata.',
        draw: 'Nessuna squadra è sopravvissuta.',
    },
    time: {
        blue: 'Tempo scaduto: hai più unità in campo.',
        red: 'Tempo scaduto: il nemico ha più unità in campo.',
        draw: 'Tempo scaduto: parità di forze.',
    },
};

export function createMatch(game) {
    const state = {
        running: true, winner: null, reason: '', time: 0,
        progress: { blue: 0, red: 0 },
        counts: { blue: 0, red: 0 },
    };
    const $ = id => document.getElementById(id);
    $('restart-game').addEventListener('click', () => location.reload());

    const inBase = (s, team) =>
        Math.hypot(s.position.x - BASES[team].x, s.position.z - BASES[team].z) < BASE_RADIUS;

    function end(winner, reason) {
        state.running = false;
        state.winner = winner;
        state.reason = reason;
        issueStop(game, game.soldiers);
        $('match-title').textContent = TITLES[winner];
        $('match-copy').textContent = REASONS[reason][winner];
        $('match-stats').textContent =
            `Tempo: ${fmtTime(state.time)} · Nemici eliminati: ${game.stats.blue.kills} · ` +
            `Alleati caduti: ${game.stats.blue.lost}`;
        $('match-result').hidden = false;
        game.log(`Operazione conclusa: ${TITLES[winner]}.`, winner === 'blue' ? 'good' : 'bad');
    }

    function update(dt) {
        if (!state.running) return;
        state.time += dt;
        game.time = state.time;

        const counts = { blue: 0, red: 0 };
        for (const s of game.soldiers) if (!s.userData.dead) counts[s.userData.team]++;
        state.counts = counts;

        if (!counts.blue || !counts.red) {
            const winner = !counts.blue && !counts.red ? 'draw' : counts.blue ? 'blue' : 'red';
            return end(winner, 'elimination');
        }

        const captured = [];
        for (const owner of ['blue', 'red']) {
            const attacker = owner === 'blue' ? 'red' : 'blue';
            let att = 0, def = 0;
            for (const s of game.soldiers) {
                const d = s.userData;
                if (d.dead || d.downed || !inBase(s, owner)) continue;
                if (d.team === attacker) att++;
                else def++;
            }
            const p = state.progress[owner];
            if (att > 0 && def === 0) state.progress[owner] = Math.min(1, p + dt * att / CAPTURE_TIME);
            else state.progress[owner] = Math.max(0, p - dt * 0.05);
            if (state.progress[owner] >= 1) captured.push(attacker);
        }
        if (captured.length === 2) return end('draw', 'base');
        if (captured.length === 1) return end(captured[0], 'base');

        if (state.time >= MATCH_LIMIT) {
            const diff = counts.blue - counts.red;
            return end(diff > 0 ? 'blue' : diff < 0 ? 'red' : 'draw', 'time');
        }
    }

    function statusText() {
        if (!state.running) return 'OPERAZIONE CONCLUSA';
        if (state.progress.blue > 0.02)
            return `ATTENZIONE: BASE ALLEATA SOTTO ASSEDIO ${Math.round(state.progress.blue * 100)}%`;
        if (state.progress.red > 0.02)
            return `BASE NEMICA IN CONQUISTA ${Math.round(state.progress.red * 100)}%`;
        return 'OBIETTIVO: CONQUISTA LA BASE NEMICA';
    }

    return { state, update, statusText };
}
