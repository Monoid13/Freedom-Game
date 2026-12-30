# Vesperstone · Quick guide

**[Download the game](https://github.com/Monoid13/Freedom-Game/releases/latest/download/index.html)** · [Controls](#controls) · [Supplies](#supplies) · [Builds](#lanterns-and-builds) · [Field notes](#field-notes) · [Saves](#save-and-return)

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

| Creature | HP | Counter |
|:---:|:---:|---|
| <img src="docs/guide/field/husk.png" width="68" alt="Stooped figure in a torn hood"><br>Husk | 1 | Shove a stone husk into another husk to kill both. |
| <img src="docs/guide/field/lurcher.png" width="68" alt="Spiny hound with red eyes"><br>Lurcher | 1 | Sidestep. It moves up to two tiles and hits behind you too. |
| <img src="docs/guide/field/moth.png" width="68" alt="Four wings with gold eyespots"><br>Lamp Moth | 1 | Darken its tile to stop and strike it. It flies over pits. |
| <img src="docs/guide/field/cantor.png" width="68" alt="Red robes and an open book"><br>Cantor | 1 | Leave the line or hide behind a pillar or creature. |
| <img src="docs/guide/field/brute.png" width="68" alt="Broad shoulders and a bell helmet"><br>Bellringer | 3 | Dodge its three-tile swing. Strike during recovery. |
| <img src="docs/guide/field/monstrance.png" width="68" alt="Sunburst on a walking shrine"><br>Monstrance | 1 | Light it to illuminate two tiles around it. |
| <img src="docs/guide/field/echo.png" width="68" alt="Blue mirror in a dark hood"><br>Echo | 1 | It mirrors steps in reverse. Waiting won’t prevent a nearby attack. |
| <img src="docs/guide/field/eclipse.png" width="68" alt="Black disk with a violet halo"><br>Eclipse | 2 | Use a Flare. Ordinary light fails nearby. |
| <img src="docs/guide/field/snuffer.png" width="68" alt="Pointed hood with a hanging bell"><br>Snuffer | 1 | Guard braziers with your beam. Firelight won’t hold it. |
| <img src="docs/guide/field/wraith.png" width="68" alt="Floating shroud with bone claws"><br>Wraith | 2 | Expect it through walls and over pits. Its strike costs two hearts. |

Stone casts shadows. Ten turns of brazier or moonlight can wake a creature permanently.

**Turning Lamp** rotates every two turns. **Drowned Choir** reverses light and dark. **Field of Candles** turns kills into eight-turn lights.

</details>

<details>
<summary>Stations, daily runs and all eight vigils</summary>

**Stations** — 24 puzzles. Match par. **Z** undoes, **R** restarts, **H** shows a step when available.

| 1 · Turn Your Back · Par 3 | 2 · The Long Slide · Par 3 |
|:---:|:---:|
| ![Your beam holds a husk across the passage between two pillars.](docs/guide/field/station-1.jpg) | ![A moonlit husk sits around the corner, two tiles from a pit.](docs/guide/field/station-2.jpg) |
| Close the shutter to draw it closer. | Get to its left. One shove spans the gap. |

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

| Floor · Keeper | HP | Counter |
|:---:|:---:|---|
| <img src="docs/guide/field/sexton.png" width="68" alt="Gravedigger carrying a shovel"><br>4 · The Sexton | 4 | Shove a husk into him. After each wound, check the farthest dark grave. |
| <img src="docs/guide/field/saintA.png" width="68" alt="Gold halo and folded hands"><br>8 · Saint of the Lance | 5 | Step out of the three-tile line. A thrust costs two hearts. |
| <img src="docs/guide/field/saintB.png" width="68" alt="Silver crescent and blue robes"><br>8 · Saint of the Censer | 5 | Leave all eight adjacent tiles, including the diagonals. |
| <img src="docs/guide/field/drownedSun.png" width="68" alt="Golden face with pointed rays"><br>12 · The Drowned Sun | 20 | High tide reverses light and dark. Dodge rows, columns and diagonals. Late attacks cover all eight directions. |

![The Lance on the left has a red warning. The Censer on the right is held. Claws mark your tile.](docs/press/4-keeper.jpg)

**Floor 8** — Only the nearer twin freezes when you light both. Here, waiting costs two hearts. Sidestep the Lance. The last Saint can’t be held twice running.

</details>

<details>
<summary>Both endings · spoilers</summary>

| Dawn · A Long Afternoon | Dusk · Evening |
|:---:|:---:|
| ![The sun shines above the church and stone figures cast long shadows.](docs/guide/field/dawn.jpg) | ![Under the stars, the lantern bearer sits facing the gathered creatures.](docs/guide/field/dusk.jpg) |
| Defeat the Sun without both earlier shades or let the final shade burn. | Save all three shades in order. Sexton → last Saint → Sun. |

**Save a shade** — Darken it by your next action. Keep it dark, stand on it and **Wait**. Each shade hastens later bells by up to six turns.

</details>

## Save and return

**Menu → Save and leave → Continue.** Daily and normal runs share one slot. Lessons and Stations leave it intact. Death ends the run. Discoveries and unlocks remain in **Codex** and **Ledger**.

**Moving devices?** Use **Settings → Carry progress → Copy the text**. On the new device choose **Bring it in** from the title screen’s settings.
