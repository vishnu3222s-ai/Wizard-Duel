# Wizard Duel

A small browser-based, two-level elemental wizard battle built with vanilla JavaScript and the HTML5 Canvas API. No build step or dependencies are required.

## Play

Open `index.html` in a browser, or serve the project locally (for example, with the VS Code Live Server extension), then select **Start Game**.

### Controls

| Action | Keyboard | On-screen control |
| --- | --- | --- |
| Move | `W` / `A` / `S` / `D` or arrow keys | — |
| Cast Fire | `1` | Fire button |
| Cast Water | `2` | Water button |
| Cast Earth | `3` | Earth button |
| Cast Air | `4` | Air button |
| Restart | — | Restart button |

## Spell matchups

Use the spell that counters the rival's element to deal much more damage:

| Spell | Counters |
| --- | --- |
| Fire | Earth |
| Water | Fire |
| Earth | Air |
| Air | Water |

The rival's current element is shown in the **Rival's Weakness** panel. A successful counterspell deals 34 damage; other spells deal 7 damage.

## Game features

- Two stages, with a shifting obstacle arena in the second stage
- Four elemental spells and enemy projectile attacks
- Health, score, and countdown timer
- Canvas-drawn wizards, projectiles, and particle effects
- Keyboard and clickable spell controls
- Restart and level progression

## Project files

- `index.html` — game layout and controls
- `style.css` — responsive layout and visual styling
- `game.js` — game state, input, combat, and canvas rendering

## Technologies

- HTML5
- CSS3
- Vanilla JavaScript
- HTML5 Canvas
