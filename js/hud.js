import { SOLDIER, fmtTime } from './config.js';
import { worldToScreen } from './camera.js';

const FORMATION_NAMES = { line: 'LINEA', column: 'COLONNA', wedge: 'CUNEO' };

export function createHUD(game) {
    const $ = id => document.getElementById(id);
    const ui = {
        time: $('match-time'), status: $('game-status'),
        blueCap: $('blue-capture'), redCap: $('red-capture'),
        units: $('units'), selected: $('selected-count'),
        formation: $('formation-name'), log: $('event-log'), coords: $('coords'),
    };
    const canvas = $('overlay');
    const ctx = canvas.getContext('2d');

    function resize() {
        const dpr = Math.min(window.devicePixelRatio, 2);
        canvas.width = innerWidth * dpr;
        canvas.height = innerHeight * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    function log(text, kind = '') {
        const li = document.createElement('li');
        li.textContent = text;
        if (kind) li.className = kind;
        ui.log.prepend(li);
        while (ui.log.children.length > 6) ui.log.lastElementChild.remove();
    }

    function setCoords(text) { ui.coords.textContent = text; }

    function update(match) {
        const st = match.state;
        ui.time.textContent = fmtTime(st.time);
        ui.status.textContent = match.statusText();
        ui.blueCap.style.width = `${Math.round(st.progress.blue * 100)}%`;
        ui.redCap.style.width = `${Math.round(st.progress.red * 100)}%`;
        ui.units.textContent = `${st.counts.blue} / ${st.counts.red}`;
        ui.selected.textContent = game.selection.length;
        ui.formation.textContent = FORMATION_NAMES[game.formation];
    }

    function draw() {
        ctx.clearRect(0, 0, innerWidth, innerHeight);

        const box = game.dragBox;
        if (box) {
            const x = Math.min(box.x0, box.x1), y = Math.min(box.y0, box.y1);
            const w = Math.abs(box.x1 - box.x0), h = Math.abs(box.y1 - box.y0);
            ctx.fillStyle = 'rgba(231,202,114,0.08)';
            ctx.strokeStyle = '#e7ca72';
            ctx.lineWidth = 1;
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
        }

        for (const s of game.soldiers) {
            const d = s.userData;
            if (d.dead) continue;

            if (d.selected) {
                const f = worldToScreen(game.camera, s.position.x, 0, s.position.z);
                ctx.strokeStyle = '#e7ca72';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.ellipse(f.x, f.y, 13, 7, 0, 0, Math.PI * 2);
                ctx.stroke();
            }

            if (d.selected || d.downed || d.health < SOLDIER.maxHealth) {
                const h = worldToScreen(game.camera, s.position.x, 2.05, s.position.z);
                const w = 34, bh = 4;
                const frac = d.downed ? d.downTimer / SOLDIER.downedTime : d.health / SOLDIER.maxHealth;
                ctx.fillStyle = 'rgba(10,12,10,0.7)';
                ctx.fillRect(h.x - w / 2 - 1, h.y - 1, w + 2, bh + 2);
                ctx.fillStyle = d.downed ? '#e0b44a' : frac > 0.5 ? '#8cc25a' : frac > 0.25 ? '#d9a13a' : '#c24a3a';
                ctx.fillRect(h.x - w / 2, h.y, w * Math.max(0, frac), bh);
                if (d.downed) {
                    ctx.fillStyle = '#f0d58a';
                    ctx.font = 'bold 10px Arial';
                    ctx.textAlign = 'center';
                    ctx.fillText(d.rescuer ? 'SOCCORSO' : 'A TERRA', h.x, h.y - 4);
                    ctx.textAlign = 'start';
                }
            }
        }
    }

    return { log, update, draw, setCoords };
}
