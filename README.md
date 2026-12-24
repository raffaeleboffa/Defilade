# DEFILADE: prototipo tattico

## Avvio
Gli import ES module non funzionano aprendo direttamente index.html. Dalla cartella del progetto esegui:

    py -m http.server 8000

poi apri http://localhost:8000 nel browser. Three.js viene caricato da CDN, quindi serve internet.

## Controlli
- Click / trascina: seleziona (SHIFT per aggiungere)
- Tasto destro: muovi, oppure attacca se clicchi un nemico
- H: tieni posizione · X: ferma
- G: avanzata automatica on/off
- 1 / 2 / 3: linea, colonna, cuneo
- WASD: muovi camera · Q / E: ruota · tasto centrale: orbita · rotella: zoom

## Struttura
- js/config.js: parametri di bilanciamento
- js/world.js: mappa, ostacoli, linea di vista
- js/navigation.js: pathfinding A* su griglia
- js/soldier.js: modello procedurale e animazioni
- js/combat.js: tiro, danni, a terra, morte
- js/ai.js: decisioni dei soldati
- js/movement.js: movimento, separazione, collisioni
- js/orders.js: formazioni e ordini
- js/effects.js: traccianti e polvere
- js/camera.js, js/controls.js, js/hud.js, js/match.js, js/main.js
