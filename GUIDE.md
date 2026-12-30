# Vesperstone player’s guide

Carry a lantern through twelve floors of a drowned cathedral. **Look at a husk to stop it. Look away to let it approach. Strike while it’s dark.** You have as much time as you like to think between actions.

[First descent](#your-first-descent) · [Controls](#controls) · [Combat](#read-the-board) · [Supplies](#oil-ash-and-the-bell) · [Equipment](#build-around-your-lantern) · [Progress](#save-and-return) · [Spoilers](#keepers-and-endings)

## Your first descent

Open the game in a browser with WebGL2. If you have the offline build, open its `index.html`. Choose **Lessons** on the title screen or **Take the lessons** when you first choose **Descend**. The five lessons use no oil and have no bell.

1. **Hold the passage.** In the first lesson, go right six times. The husk stops when your beam reaches it. Go up once into the alcove, then up again to light the brazier. Go right onto the stair.
2. **Let one through.** In the second lesson, close the shutter with **F**. Wait three times with **Space**. The husk is now beside you, ready to hit you. Press **Right** to strike it. One more wait would cost you your heart. Follow the passage right to light the brazier, then double back to the stair below the passage.
3. **Try a real floor.** Choose **Descend**. Your first run starts with the Hooded Lantern. Find the stair before moving and plan a route past every cold brazier. Walk into each brazier from an adjacent tile to light it. Once the stair opens, go straight there if you can. You can leave enemies behind.

Floors **4, 8 and 12** have keepers. Defeat the keeper or keepers to proceed. Lighting every brazier is optional on those floors.

## Controls

These are the default bindings. Directions are up, down, left and right. North stays at the top in both board views.

| Action | Keyboard | Mouse or touch | Gamepad |
|---|---|---|---|
| Step, strike, shove or interact | Arrows or WASD | Click or tap a neighbour, swipe or use the direction pad | D-pad or left stick |
| Turn without stepping | Shift + direction, or T then direction | Right-click, or Turn then direction | LB + direction |
| Open or close shutter | F | Shutter button | X |
| Wait | Space | Wait button or tap yourself | A during normal play |
| Inspect | X then directions | Hover or press and hold | Y then direction |
| Choose a tool | 1, 2 or 3 | Select its icon | RB cycles tools |
| Confirm or cancel aim | Enter or Esc | Tap the selected target or cancel | A or B |
| Pause | P | Menu | Start |

**Aiming is free.** Move the target to compare forecasts. Cancel to keep the charge and the turn. Tools without a target, such as the Hand Bell, can fire immediately when selected. Tapping a distant tile can start a walk of several turns. Tap again or press **Esc** to stop.

For more time to check moves, turn on **Settings → Play → Show, then act**. The first press previews an action and the second commits it. **Ask before a fatal move** adds a check when an action would take your last heart. Under **Sight**, try **Board view → Flat** for a square overhead grid, or adjust contrast, text size and motion.

## Read the board

Your action comes first. You face the direction you move. The game uses **the light you see now** to decide what happens when you press toward an adjacent creature. Then it checks the light again to decide who can act.

| What you see | What to do |
|---|---|
| An ordinary creature in light | It’s stone. Press toward it to shove. Check the far end of the lane first. |
| An ordinary creature in darkness | It’s flesh. Press toward it to strike for one damage. You turn toward it as you strike. |
| An open eye above a creature outside a preview | It’s awake. Light won’t stop it. You can strike it even in your beam. |
| A solid, clawed outline on a tile | An attack is aimed there. Step out, kill the attacker or hold it in light. |
| A broken outline | The attack is on hold. Turning away can release it on that very turn. |
| Diamonds at a creature’s feet | Count the filled ones to see how many hearts it has left. |

During a **preview**, open and shut eyes show which creatures will be free or held for that action. A gold skull predicts a kill. A red skull on your side warns of heart loss. Read the forecast to see how much.

**Example.** A husk stands immediately to your right, outside your beam. Pressing Right now strikes it. Turning right in place first spends a turn and makes it stone. Pressing Right after that shoves it. Choose the shove if there’s a second husk or a pit down the lane.

- A sliding creature that hits another normally deals one damage to **both**, even through stone. A wall normally stops the slide harmlessly. Moving an attacker with a shove cancels its raised attack.
- A pit kill pays double ash. Lamp Moths and Wraiths can cross pits.
- A creature held in brazier light or moonlight for ten turns wakes for good. Use that time to get past it.
- A stone body can cast a shadow. Before you push it away, check what your beam will reach behind it.

### Creatures that change the plan

| Creature | Tactic |
|---|---|
| Lurcher | Leave room for a two-tile approach. Its blow can reach the tile behind you. |
| Lamp Moth | Close the shutter away from other light. It moves in light and rests in darkness, where you can strike it. |
| Cantor | Leave its row or column. A pillar or another creature can block the song. |
| Bellringer | You can’t shove it. Dodge its wide swing, then use its recovery turn. |
| Monstrance | Light it to illuminate two tiles around it. Check whether a brazier will keep it shining when you turn. |
| Echo | It steps opposite your movement. Turn in place to keep it still, but it can still attack up close. |
| Eclipse | It swallows nearby light. A Flare still works. |
| Snuffer | Use your lantern to stop it before it puts out a brazier. Firelight alone won’t hold it. |
| Wraith | It can come through a wall. Check for an awake eye before trusting your lantern. |

On **The Drowned Choir**, light frees and darkness holds. On **The Turning Lamp**, the beam rotates every two turns. In **The Field of Candles**, a kill leaves eight turns of light. Check the floor rule before planning a strike.

## Oil, ash and the bell

**Oil.** An open lantern normally burns one oil per turn. At zero it still lights the tile directly ahead. An ordinary kill restores 3 oil, a flask 15 and the next floor 8. The Gathering’s arrivals and the Sexton’s summoned husks give no oil or ash.

**The Gathering.** Closing the shutter saves oil, but normally runs the bell countdown twice as fast. The first toll usually comes after 30 turns. Later tolls come closer together and bring reinforcements. On keeper floors the bell wakes the keeper instead. Turning, waiting and working the shutter all spend turns.

**Hearts and ash.** Kills earn ash. Walk into a shrine to shop for supplies or recover two hearts for 16 ash. Between floors, choose **Mend for ash** before taking your boon if you need healing. One heart costs 30 ash, then 55, then 80. From vigil 4, shrine healing and between-floor mending disappear.

**Boons and omens.** Take a reward after a floor or decline it for 2 ash. When choosing a route, read both omens. **Old Embers** starts you with a lit brazier but also brings a Snuffer.

## Build around your lantern

| Lantern | How to unlock it | How to play it |
|---|---|---|
| Hooded Lantern | Available immediately | Sweep a four-tile cone across groups. Leave one flank dark for strikes. |
| Bullseye | Reach floor 3 | Hold a long corridor with a narrow nine-tile beam. You start with one extra heart. |
| Votive | Light 25 braziers across runs | Cover two tiles all around. Oil burns every other turn and closing the shutter won’t hurry the bell. |
| Janus Lamp | Defeat the keeper on floor 4 | Cover three tiles ahead and behind. Use the dark sides to fight and check the rear beam before turning. |

**Relics** change your rules for the descent. **Tools** spend charges. Carry up to three tools. Each recovers one charge when you enter a new floor, up to its limit. Taking a duplicate refills that tool and raises its limit by one.

| If you like… | Try this combination |
|---|---|
| Setting an ambush | **Blackened Knife + Snuffing Cap.** Snuff your own tile for +1 strike damage with the shutter open. Check which nearby attackers you’ll free. |
| Holding a doorway | **Held Breath + Blessed Salt.** Lay a line across the approach to block footsteps for eight turns. Pouring salt also gives your next strike +1 damage. |
| Keeping the lamp full | **Tallow Hands + Grave Candle.** Place a candle beside you to hold a passage and recover up to 8 oil. Wait until there’s room in your lamp. |

## Save and return

Use **Menu → Save and leave**, then **Continue** on the title screen. Regular and daily descents share one saved run. Starting a replacement ends the previous run if you confirm. Lessons and Stations leave it intact.

If you lose your last heart, the descent ends. You keep your discoveries and unlocks for the next run.

Progress stays in this browser. Before clearing browser data or switching devices, use **Settings → Carry progress → Copy the text**. Keep the text somewhere safe. On the other device open the same menu from the title screen, paste the text and choose **Bring it in**.

- **Codex** records discoveries. **Ledger → Deeds** shows how close you are to unlocking more choices.
- **Stations** are 24 fixed puzzles. Try to match par, the shortest solution. Use **Z** to undo, **R** to restart and **H** for a step when offered.
- **Daily descent** gives everyone the same seed and lantern at vigil 0, changing at midnight UTC. For a repeatable run of your own, enter a seed when choosing a lantern and keep the lantern and vigil the same.
- **Vigils** add difficulty rules. Reach an ending at your highest open vigil to unlock the next one, up to 8. The unlock applies to every lantern.

## Keepers and endings

<details>
<summary>Show tactics for floors 4, 8 and 12</summary>

- **The Sexton, floor 4.** Before his first wound he raises husks instead of striking. Line up a stone husk and shove it into him. After a hit, look for him at a distant dark grave.
- **The Twin Saints, floor 8.** If both are lit, only the nearer one is held. Watch the free Saint. When one remains, light can’t hold it for two turns in a row.
- **The Drowned Sun, floor 12.** Watch the tide beside its health. At high tide light frees and darkness holds. Move clear of marked rows, columns and diagonals. Near the end all eight directions can burn at once.

</details>

<details>
<summary>Show how to reach both endings</summary>

**Dawn** follows victory over the Drowned Sun if you arrive with fewer than two shades or let its shade burn.

For **Dusk**, collect the shade left by the Sexton and the one left by the last Saint. You have one action after each falls to get its tile into darkness. Close the shutter if needed and watch for other light sources. Keep the tile dark, stand on it and **Wait**. Each shade brings the first bell up to six turns closer on later floors.

Carry both to floor 12. When the Sun falls, keep its shade dark and wait on it too.

</details>
