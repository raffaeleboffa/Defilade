import * as THREE from 'three';
const d = document.getElementById('caricamento');
let top = 0;
const show = v => { top = Math.max(top, v); d.firstChild.textContent = `CARICAMENTO ${top}%`; d.querySelector('i').style.width = top + '%'; };
const done = () => { show(100); window.pronto = true; d.remove(); };
THREE.DefaultLoadingManager.onProgress = (url, n, tot) => show(Math.round(n / tot * 100));
THREE.DefaultLoadingManager.onLoad = () => setTimeout(done, 300);
setTimeout(done, 60000); // sicurezza se un file resta appeso
