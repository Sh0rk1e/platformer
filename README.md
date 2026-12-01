# Neon Pulse Platformer

A small browser platformer built with vanilla JavaScript, ES modules, Canvas 2D, JSON level data, localStorage saves, and Web Audio.

## Run

Because levels are loaded with `fetch`, open the project through a local web server rather than directly as a `file://` page. For example:

```text
python -m http.server 8000
```

Then open `http://localhost:8000/` from this directory.

## GitHub Pages

The repository includes an automatic Pages deployment workflow. After GitHub finishes the workflow, the game will be available at:

`https://sh0rk1e.github.io/platformer/`

## Controls

- Move: `A/D` or arrow keys
- Jump: `Space`
- Dash: `Shift` or `K`
- Pause: `Escape`
- Restart: `R`
- Return to menu: `M`
- Toggle collision debug view: `F3`

On small screens, touch controls appear automatically. Levels 5–14 add bounce pads, gravity zones, teleporters, boost zones, fragile platforms, moving-platform routes, and multi-mechanic finale challenges.

Progress and settings are stored in the browser's localStorage. Add `?debug` to the URL to start with debug rendering enabled.

## Level format

Built-in levels live in `levels/builtin/` and are listed in `manifest.json`. Rectangular objects use `x`, `y`, `w`, and `h`. Levels may contain platforms, hazards, goals, checkpoints, collectibles, enemies, message triggers, moving platforms, doors, switches, bounce pads, boost zones, gravity zones, teleporters, and fragile platforms.

## Current architecture

- `src/core/game.js`: game state, progression, interactions, and frame loop
- `src/entities/`: player, enemies, and effects
- `src/render/renderer.js`: Canvas rendering and camera
- `src/systems/`: level normalization, audio, and persistence
