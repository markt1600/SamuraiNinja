# ZAN — one cut decides

A samurai duelling game in the browser. Ink-and-paper visuals, directional sword combat, five duels up a ladder.

Static site: open `index.html` through any web server (`python3 -m http.server`). No build step. Three.js r164 is vendored in `vendor/`.

## V82 sound

Open **Sound & headphones** on the title screen. Adjust music, combat, voices and
environment independently. Use **Test direction** to hear left, right and rear
strikes. Headphone mode uses Web Audio HRTF positioning relative to the player
and the camera heading. Settings persist when browser storage is available.

Realistic is the default. Cinematic emphasizes impacts and stretches samples further
during slow motion. Authentic mutes the score, including its reverb. The profiles
work independently of the game mode.

The 44 existing takes in `audio/` are combined with procedural weather, local
reflections, material impacts and breathing. Fighters use different pitch and
breath settings on shared recordings. No remote audio service is required.

## V81 gameplay

Choose a mode and starting ground on the title screen. Press Esc to return to the menu.
Use WASD to move, left click or J to cut, right click or K to guard, E to thrust and
Space to dodge. Step back to pull free after a deep strike. In a bind, push forward
or dodge away. Q or Tab cycles opponents.

- **Ladder** keeps the five original encounters and the mercy choice.
- **Realism** requires actual blade interception, hides most indicators and carries impairments forward.
- **Cinematic** emphasizes impact pauses, ink spray and slow motion.
- **Survival** carries blood loss and active injuries across successive rounds.
- **Dojo** offers a stationary target, guard practice, a parry drill and free sparring. R resets the drill.
- **Battlefield** puts four independent fighters in the ring.
- **Ronin** rotates through five locations. Mercy earns extra reputation, which can influence surrender.
  Choose a blade or arm guards, dress wounds or spend two coins to recover at camp.

Runs last for the current session. Snow compresses underfoot, and the two reflective ice
patches reduce traction. Blades can cut marked wood and bamboo around the court.
The active fall blends spring-driven joints with an animated pose. Injury and blood
loss are tuned for gameplay. The model uses joint hit zones and attached wound geometry.

## Sword motion and injuries (V80)

Cuts follow a continuous arc through the chamber, crossing and follow-through.
The torso turns ahead of the hands, and the cutting edge rotates into the swing.
A committed cut has limited tracking. Stepping off the line late in a windup
can leave the attacker facing the wrong way. Reaching too far can miss entirely.

The blade keeps its length across different fighter builds. Its curve is
sampled for contact, and a guard sends it back toward the attacker. A dropped
sword can pivot on its tip or hilt before settling in the snow.

Minor wounds gradually clot. Exertion increases blood loss, and deep torso
injuries can bleed internally. Head injuries shorten the parry window, chest
wounds delay posture recovery, and a severe sword-arm injury can end the duel.
The injury thresholds are gameplay approximations. The existing cinematic
finishers remain scripted.

The new character shapes, folded collars, wrapped grips, curved swords, snow
texture, timber details, cedar branches and distant ridgelines are procedural.
The controls are unchanged. Run `npm test` to check the default and classic games.

## Contact and injuries (V79)

The default game at `index.html` now checks the moving blade against the posed
fighters at 60 simulation steps per second. Serve the repository with
`python -m http.server 8000` and open http://localhost:8000/. The separate
`classic.html` simulation is unchanged.

Hold **S** and click to cut low. On touch, pull back and tap the attack pad.
Use **A** or **D** to choose a side. A sidestep must move you clear of the blade.
Watch the status below each posture bar for impaired grip, limping and bleeding.

A raised arm can intercept a cut. Contact speed, attack direction and the
struck region determine the result. Repeated shallow wounds, a single critical
injury and gradual collapse from blood loss have different outcomes. Between
duels the lightest wound heals, bleeding stops, and remaining impairments ease.
Retry restores the condition at the start of that duel.

Blood, wound shapes and exposed tissue are stylized. Collision spheres,
effective masses, blood loss and injury thresholds are gameplay approximations.
Directional guards still assist interception and finishers are scripted.
Run `node tests/duel.cjs` for the default game's posed combat tests or
`npm test` for the full suite.

## How it plays

- **Three guards** — high, left, right. Your blade sits in one of them; your cut comes from the guard you hold.
- **Guard** the side the cut comes from to block it. Blocking costs posture.
- **Parry** by pressing guard just before impact: the attacker reels and you get a fast riposte.
- **Feint** by pressing guard early in your own swing.
- **Thrust** drives the point forward. A guard, parry or sidestep can stop it.
- **Dodge** sideways to leave the attack line or backward to open distance.
- An incapacitated fighter kneels. Finish the duel or show mercy.
- A **broken guard** leaves a fighter open to a strike until recovery.
- Arm wounds weaken attacks and parries. Leg wounds reduce mobility.
- Two cuts landing together lock the blades in a **bind**: keep driving forward to win it and shove, kick, pommel-strike or throw.
- A kneeling opponent can be finished cleanly (attack), with a **fatality** (F — both arms, then the head), with **bare hands** (G), or spared (M).
- Every kill is followed by a slow-motion **replay** from a second camera; click to skip.
- The fifth duel is **two against one**; Q / Tab (or the Target button) switches who you face.

| | Desktop | Touch |
|---|---|---|
| Move | W A S D | left pad |
| Cut | left click (J): high by default, from the left while moving left (A), from the right while moving right (D) | tap the red pad, same rule; or swipe it toward a side |
| Thrust | double click (E, L, middle click) | double tap the red pad, or swipe it down |
| Guard / parry / feint | right click (K, Shift): guards high, or the side you are moving to | Guard button |
| Dodge | Space | Dodge button |
| Finish / mercy | F / M | on-screen buttons |

## Code

| File | What it holds |
|---|---|
| `src/main.js` | ladder, duel flow, camera, HUD |
| `src/contact.js` | swept collisions, impact energy, injury and blood loss |
| `src/duel.js` | combat rules (`Fighter`, `Duel`) and the opponent AI |
| `src/figure.js` | the posed figure: pose library, IK, stepping, beheading |
| `src/gfx.js` | renderer, ink-outline post pass, arena, blood / sparks / snow / trails |
| `src/replay.js` | snapshot tape and effect log for the kill replay |
| `src/input.js` | keyboard, mouse and touch → one intent per frame |
| `src/audio.js` | recorded fight effects (`audio/`, CC0 — see `audio/ATTRIBUTION.md`) and a live-synthesised orchestral score that follows the duel |

`window.ZAN.sim(seconds, intent)` steps the simulation without rendering, for tests.

The previous physics-sword version of the game (V65) is still playable at `classic.html`; its notes are in `README-classic.md`.
