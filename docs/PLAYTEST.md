# Vesperstone playtest

Record the build, device, browser version, input, board view, seed, lantern, vigil, floor and turn. For a missed tap or an unexpected hit, save the forecast and the next board if possible. These checks still need people and physical devices.

| Check | Try | Watch for |
|---|---|---|
| Phone | Play both ways up. Hold to inspect, aim a tool at the far corners, cancel, then tap a back-row creature near its feet. Repeat in Flat. | The highlight follows your finger. No tap hits a neighbour or spends a turn after cancellation. Toolbar buttons remain reachable. |
| Safari | On iPhone or Mac, leave a run in progress, switch apps, return and reload. Switch board views and check sound after returning. | The descent resumes at the same turn. The selected view persists. Look for a blank board or silent audio after the next input. |
| Graphics card | On floor 7, walk past the columns and light a brazier during a crowded attack. Try high detail and reduced motion. | Record the GPU and detail setting. Check for stalls, flashing stone, lost shadows and a reflection that lags behind its owner. Can you count health diamonds and see all four edges of a marked tile near the rim? |
| Gamepad | Use the direction pad for movement and LB plus a direction for turning. Aim with RB, back out, then disconnect and reconnect in a menu. | A turn in place costs one turn. Cancelling a target costs none. Focus stays visible and one press makes one choice. |
| Sound | Compare the bell, a strike warning and a shove under the late-floor music at a comfortable level. Repeat on speakers and headphones. | Can you identify each cue with your eyes closed? Note masking, crackle and sudden changes of volume. |
| First-time players | Let a newcomer play the lessons without coaching. Before a shove, ask what will move and which enemies can attack. After a death, ask what they would change. | Record the first point of hesitation and their explanation in their words. Compare the two board views with different players starting in each. |
| Returning players | Resume a saved run, compare a tool against its alternative, and finish a descent or open the next vigil. | Can the player explain a synergy or conflict, find the next challenge and identify which progress was saved? |

For vigils 1 and 2, try the same seed with Janus. Record which awake creatures crossed a beam and whether you could see them before moving.
At the first encounter in the rear beam, ask whether the next move will strike or shove. Note if the extra awake creature offered an easier kill.
Alternate which vigil each tester plays first so learning the room does not always favour vigil 2.
When a brazier lights a Monstrance, predict what turning away will do. When an Echo marks your tile, predict the cost of waiting.

When a player finds a second item for a pair, ask what changed before explaining the combination.
For Blackened Knife and Snuffing Cap, see whether they find a stronger strike with the shutter open and notice which creatures become free.
For Held Breath and Blessed Salt, record the next strike and whether a wait intervened.
For Tallow Hands and Grave Candle, ask what would make them save the Candle for later.
Using a screen reader, move the Cap target from your own tile to two tiles away. Listen for the new direction, any attack and the change in Knife damage.
Cancel the aim and check the turn and remaining charges.

For a repeatable CPU check, use a Hooded Lantern action log at vigil 0. The following records one complete descent,
then samples the first 16 actions on floor 7 at normal speed. Use the same log for both builds.

```sh
mkdir -p artifacts
node --input-type=module > artifacts/press3-actions.json <<'JS'
import { playRun } from './tools/bots.ts';
const actions = [];
playRun('lookahead', 'hooded', 'press3', 0, { depth: 4, width: 7 }, (_, a) => actions.push(a));
console.log(JSON.stringify(actions));
JS
FLOOR=7 REPEATS=1 node tests/visual/slow.mjs artifacts/press3-actions.json press3 1
```

The script counts layouts through the end of each action and adds the first animation callback to the response time.
It omits drawing, input delivery and display latency. Use a physical device to judge how the game feels.
