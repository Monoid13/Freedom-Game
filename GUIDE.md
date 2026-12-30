# Vesperstone · Quick guide

**[Download the game](https://github.com/Monoid13/Freedom-Game/releases/latest/download/index.html)** · [Controls](#controls) · [Supplies](#supplies) · [Builds](#lanterns-and-builds) · [Reference](#field-notes) · [Saves](#save-and-return)

## TL;DR

**Light freezes a husk into stone. Darkness makes it vulnerable.** Step toward stone to shove, toward flesh to strike.

- **Goal** — Walk into each brazier (dashed flame), then take the stair. Skip fights.
- **Floors 4, 8 and 12** — Defeat the keepers instead.
- **Before moving** — Check the forecast. Enable **Settings → Play → Show, then act** to preview on the first press and commit on the second.

## Three lessons in pictures

Choose **Lessons**. Each example starts on the lesson’s first turn. No oil burn or bell.

### 1. Find the stair

| **→ ×6** · Hold the husk | **↑ ↑** · Light the brazier |
|:---:|:---:|
| ![The pale husk blocks the passage. A dashed flame marks the cold brazier above you.](docs/guide/hold.jpg) | ![The brazier burns and the grate to your right becomes golden steps.](docs/guide/stair.jpg) |

The first **↑** enters the alcove. The second lights the fire. Take **→** onto the steps.

### 2. Strike before the blow

| **F, Space ×3** · Close shutter and wait | **→** · Strike preview |
|:---:|:---:|
| ![The husk raises its arms. Red claws surround your tile.](docs/guide/danger.jpg) | ![A gold skull on the targeted husk predicts a kill.](docs/guide/strike.jpg) |

The gold skull predicts a kill. Press **→** to strike. Another wait costs your last heart. After striking, **→ ×8** lights the brazier. **← ×4, ↓** takes the stair.

### 3. Shove into a pit

| **→** · Line up | **→** · Shove preview |
|:---:|:---:|
| ![Moonlight holds the husk beside a square pit.](docs/guide/shove.jpg) | ![The shove preview marks the husk for a fatal fall into the pit.](docs/guide/pit.jpg) |

Press **→** again to shove. A pit pays double ash. A collision deals 1 to both creatures. A wall normally deals none.

**Timing matters.** Current light decides strike or shove. Your new facing decides who acts next. A sliding shove cancels a raised attack. Light only delays it.

## Controls

| Action | Keyboard | Mouse or touch | Gamepad |
|---|---|---|---|
| Move or interact | Arrows / WASD | Click, tap, swipe | D-pad / left stick |
| Face in place | Shift + direction | Right-click / Turn then direction | LB + direction |
| Shutter / wait | F / Space | Buttons | X / A |
| Inspect | X then direction | Hover / hold | Y |
| Select tool | 1, 2, 3 | Tool icon | RB |
| Confirm / cancel | Enter / Esc | Tap target / cancel | A / B |
| Pause | P | Menu | Start |

Turning, shuttering and waiting cost a turn each. Inspect and aim for free. Untargeted tools can fire immediately. **Esc** stops a long walk.

Prefer square tiles? **Settings → Sight → Board view → Flat**. Both views need WebGL2.

## Read the board

| Mark | Meaning |
|---|---|
| Solid claws / broken outline | Incoming blow / held blow. Turning away can release it immediately. |
| Eye above a creature | Awake. Light can’t stop it. Strike even in your beam. |
| Open / shut eye during preview | Free to act / held after your move |
| Gold / red skull | Predicted kill / lost hearts, possibly survivable |
| Filled diamonds | Remaining creature health |

## Supplies

| Resource | Rule of thumb |
|---|---|
| Oil | Open costs 1 per turn. Empty lights one tile ahead. Kill +3, flask +15, next floor +8. Summoned creatures pay nothing. |
| Bell | Usually 30 turns to first toll. Closed shutter doubles the countdown speed. Tolls bring reinforcements or wake keepers. |
| Ash | Shrine heals 2 hearts for 16. Between floors, **Mend for ash** heals 1 for 30, then 55, then 80. Buy before choosing a boon. |
| Rewards | Take a boon or decline for 2 ash. Compare route omens. Old Embers gives a lit brazier plus a Snuffer. |

## Lanterns and builds

| Lantern | Unlock | Coverage |
|---|---|---|
| Hooded | Start | Four-tile cone |
| Bullseye | Reach floor 3 | Nine-tile line, +1 heart |
| Votive | Light 25 braziers across runs | Two-tile radius, half oil use, no shutter penalty |
| Janus | Defeat floor 4’s keeper | Three-tile cones front and back. Strike from the sides. |

Relics change rules. Carry three tools. Each regains one charge per floor. Duplicates refill and raise capacity by one.

| Pair | Play |
|---|---|
| Blackened Knife + Snuffing Cap | Snuff your tile for +1 damage. Check which enemies it frees. |
| Held Breath + Blessed Salt | Block a line for eight turns. Your next strike gains +1. |
| Tallow Hands + Grave Candle | Light a passage and recover up to 8 oil. |
| Kindling Rite + Toll of the Deep | Shove into a brazier to light it and deal 2 damage. Your first pit kill each floor heals 1. |

## Field notes

<details>
<summary>Enemies and unusual floors</summary>

| Threat | Counter |
|---|---|
| Lurcher | Sidestep. It moves up to two tiles and hits behind you too. |
| Lamp Moth | Darken its tile to stop and strike it. It flies over pits. |
| Cantor | Leave the line or hide behind a pillar or creature. |
| Bellringer | Dodge its wide swing. Strike during recovery. |
| Monstrance | Light it to illuminate two tiles around it. |
| Echo | It mirrors steps in reverse. Standing still won’t prevent a nearby attack. |
| Eclipse | Use a Flare. Ordinary light fails nearby. |
| Snuffer | Guard braziers with your beam. Firelight won’t hold it. |
| Wraith | Expect it through walls and over pits. |

Stone casts shadows. Ten turns of brazier or moonlight can wake a creature permanently.

**Turning Lamp** rotates every two turns. **Drowned Choir** reverses light and dark. **Field of Candles** turns kills into eight-turn lights.

</details>

<details>
<summary>Stations, daily runs and all eight vigils</summary>

**Stations** — 24 puzzles. Match par. **Z** undoes, **R** restarts, **H** shows a step when available.

**Daily descent** — Shared lantern and seed at vigil 0. Resets at midnight UTC. For rematches, use the same seed, lantern and vigil in a normal descent.

**Vigils** — Win at your highest unlocked vigil to add the next rule across all lanterns.

| Vigil | Added challenge |
|---|---|
| 1 | −1 maximum heart, bell 14 turns earlier, up to one extra awake creature |
| 2 | Up to two extra awake creatures in total |
| 3 | Enemy blows deal +1 damage |
| 4 | −1 more maximum heart, start wounded, lose shrine healing and mending |
| 5 | Awake Wraith on every ordinary floor |
| 6 | Leave before toll five for a boon. Keepers exempt. |
| 7 | Second arrival at the bell is an awake Lurcher |
| 8 | Your lantern holds nothing on turns when you step. Turn in place. |

</details>

<details>
<summary>Keeper tactics · spoilers</summary>

- **4 · Sexton** — Shove a husk into him. After each wound, check distant dark graves.
- **8 · Twin Saints** — Lighting both holds only the nearer one. The survivor can’t be held twice running.
- **12 · Drowned Sun** — High tide reverses light and dark. Dodge rows, columns and diagonals. Late attacks cover all eight directions.

</details>

<details>
<summary>Both endings · spoilers</summary>

**Dawn** — Defeat the Sun without both earlier shades or let the final shade burn.

**Dusk** — After the Sexton and the last Saint fall, darken each shade by your next action. Keep it dark, stand on it and **Wait**. Each shade hastens later bells by up to six turns. Repeat with the Sun’s shade.

</details>

## Save and return

**Menu → Save and leave → Continue.** Daily and normal runs share one slot. Lessons and Stations leave it intact. Death ends the run. Discoveries and unlocks remain in **Codex** and **Ledger**.

**Moving devices?** Use **Settings → Carry progress → Copy the text**. On the new device choose **Bring it in** from the title screen’s settings.
