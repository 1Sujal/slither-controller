# Slither gamepad controller

An unofficial browser console script that lets a standard gamepad steer and boost in the browser version of Slither. It also adds graphics, background, and zoom controls.

**Script:** [`slither-gamepad.js`](slither-gamepad.js)

> **Project status:** The script passes a JavaScript syntax check, but it has not yet been verified in a live game with a connected controller. Slither can change its page code or network protocol at any time.

## What it does

- Reads a connected controller through the browser's [Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/getGamepads).
- Converts the left stick's direction into a one-byte heading frame and sends it through the game's existing WebSocket.
- Sends one-byte boost on/off frames when B/Circle or the right trigger changes state.
- Uses A/Cross or Start to activate the page's Play control.
- Provides low/high graphics, a black background, and zoom controls.
- Exposes `slitherGamepadStop()` to remove its hooks and restore the prior visual settings.

The script **does not create an independent game client**. Slither's own page establishes the connection, answers the server challenge, sends the join packet, handles incoming game state, and renders the game. This script does not decode the server challenge or build a join packet.

## Requirements

- A desktop browser with the Gamepad API and Developer Tools.
- A connected controller with the [standard gamepad mapping](https://w3c.github.io/gamepad/#remapping), or a mapping that uses the same axis and button indexes.
- The official Slither Play page, loaded before joining a game.

The browser may not expose a controller until you press one of its buttons. If `navigator.getGamepads()` is unavailable or blocked by the page's permissions policy, the script cannot run. The Gamepad API can return `null` entries for disconnected controllers; the script selects the first non-null controller.

## Run it

1. Refresh the Slither page. This clears hooks or timers left by earlier versions of the script.
2. Connect your controller and open the page's Developer Tools Console.
3. Paste the full contents of [`slither-gamepad.js`](slither-gamepad.js) into the Console and run it **before pressing Play**. Review the code before pasting it; browser consoles can execute any JavaScript you give them.
4. Press a controller button so the browser recognizes the controller, then press **A/Cross** or **Start** to join. If the script logs `Play control not found`, click Play on the page once.
5. Move the left stick to steer. Press **B/Circle** or the **right trigger** to boost.

The Console should log `Packet controller ready` and, after Slither creates its gameplay connection, `Slither gameplay socket:`. The script has no build step, package installation, or API key.

### Stop or restart

Run this in the page Console:

```js
slitherGamepadStop();
```

This clears the polling timer, restores `window.WebSocket` and the captured socket's `send` method, removes its canvas/WebGL and wheel hooks, cancels its zoom animation frame, and restores the previous graphics and zoom values. Running the script again calls the previous `slitherGamepadStop()` first. If old modifications from another script remain, refresh the page.

## Controls

| Input | Action |
| --- | --- |
| Left stick | Steer while outside the deadzone |
| A / Cross or Start | Press Play while not already playing |
| B / Circle or right trigger | Boost while held |
| X / Square | Toggle low/high graphics |
| D-pad left | Set low graphics |
| D-pad right | Set high graphics |
| Y / Triangle | Toggle black background |
| LB / L1 or D-pad down | Zoom out one step |
| RB / R1 or D-pad up | Zoom in one step |
| Mouse wheel | Zoom in/out |

Button names assume the standard mapping. The actual indexes are: A `0`, B `1`, X `2`, Y `3`, LB `4`, RB `5`, right trigger `7`, Start `9`, D-pad up `12`, down `13`, left `14`, right `15`. The left stick uses axes `0` and `1`. Buttons count as pressed when `pressed` is true or `value > 0.5`. Graphics, background, and bumper/D-pad zoom actions happen once per press, rather than repeating while held.

## How the packets work

The script wraps `window.WebSocket` to find a connection whose URL ends in `/slither` (optionally followed by a query string or fragment). It can also attach to an existing `window.ws` if that socket is available. It marks the connection as joined when the official page sends a binary frame of at least 28 bytes starting with `0x73` (`s`). Once joined, it suppresses the page's one-byte heading/boost frames and sends controller frames using the socket's original `send` method. It leaves the official connection setup to the page.

| Controller event | Binary WebSocket payload |
| --- | --- |
| Left stick direction | One byte from `0` to `249` |
| Boost pressed | `FD` (`0xFD`) |
| Boost released | `FE` (`0xFE`) |

For a stick position `(x, y)`, the script calculates its angle with `atan2(y, x)`, then maps the resulting direction to a heading from `0` to `249`. It polls every `16 ms`. The stick engages outside a `0.20` radial deadzone and stays engaged until it falls to `0.14` or lower, which prevents small input noise from rapidly switching steering on and off. Small changes in angle are smoothed along the shortest circular path with a `22 ms` response time; turns larger than 45 degrees take effect immediately. Changed headings are sent at most once every `25 ms`, with a repeat after `200 ms` while the stick remains active. Releasing the stick does not send a separate stop/neutral packet. If a controller disconnects while boosting, the script attempts to send `FE`.

These are **binary bytes**, not the characters `"FD"`, `"FE"`, or a decimal number encoded as text. The script does not dispatch mouse movement or mouse button events.

### Why Play is different

Pressing A/Cross or Start clicks Slither's Play control. The official page then handles the handshake and join. The controller script does not send a standalone Play or join packet. Its join detection depends on the current page's packet shape and may break if Slither changes it.

## Visual controls

Low graphics and the black background are enabled when the script starts.

- **Graphics:** Low sets `render_mode = 1`, `want_quality = 0`, `high_quality = false`, and `localStorage.qual = '0'`. High sets `render_mode = 2`, `want_quality = 2`, `high_quality = true`, and `localStorage.qual = '1'`. The script restores the previous values when stopped.
- **Black background:** Sets the document background to black, substitutes a black tile for Canvas 2D `createPattern()` calls, and forces WebGL `clearColor(0, 0, 0, 1)` while enabled. These are page rendering hooks; results depend on Slither's current rendering path. Toggling the feature off restores normal calls, and stopping restores the original methods and inline background styles.
- **Zoom:** Reads `window.gsc` initially when it is a positive finite number, otherwise starts at `0.9`. Each button press or wheel step multiplies zoom by `1.1` or `0.9`, clamps it to `0.15–3.0`, and applies it on each animation frame. This can override the game's own zoom changes while the script runs.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `Gamepad API is unavailable` | Use a browser/page where `navigator.getGamepads` is exposed. Check the page's permissions policy. |
| Controller does nothing | Press any controller button, then inspect `navigator.getGamepads()` in the Console. Confirm the controller uses the expected mapping. |
| A/Start does not join | Paste the script before joining. If `Play control not found` appears, click Play on the page once. |
| Steering or boost does nothing | Look for `Slither gameplay socket:` in the Console. The socket URL or join frame may have changed. This script sends gameplay bytes only after it detects a join and the socket is open. |
| Steering points the wrong way | Check whether the controller's left stick uses axes `0` and `1`. A nonstandard mapping needs code changes. |
| Background flickers or zoom drifts | Refresh the page to clear older console scripts, then run this version once. The game's rendering changes can still affect these hooks. |
| Other page scripts behave oddly | Stop this script or refresh. It temporarily replaces global WebSocket, Canvas 2D, and WebGL methods. |

For a quick controller check, `navigator.getGamepads()` should show a non-null gamepad after a button press. Do not share Console output that includes private browser data.

## Known limitations

- Only the first connected controller is used. There is no controller selector, remapping UI, or configurable deadzone.
- The packet values, WebSocket URL pattern, join detection, page globals, and Play selector are tied to the current game implementation and are not a public API.
- The script has no live connection test or automatic fallback if the game's protocol changes.
- If another extension or script also wraps `WebSocket`, `createPattern`, `clearColor`, or `gsc`, the scripts may interfere.
- The black background overrides **all** Canvas 2D pattern creation while enabled; it can affect other patterned page elements.
- A/Cross and Start invoke the page control; they do not build or send join packets themselves.

## Development and verification

The source is plain browser JavaScript. To check syntax locally with Node.js:

```sh
node --check slither-gamepad.js
```

That check only verifies parsing. It does not prove controller mapping, packet compatibility, or gameplay behavior. Those still require a live manual test with a connected controller.

## Terms and affiliation

This is an independent, unofficial experiment and is not affiliated with Slither or Lowtech Studios. Slither's [Terms of Service](https://slither.io/tos/) currently restrict third-party modifications, protocol analysis, and unauthorized scripts that interact with its services. Read those terms and obtain any required permission before using or publishing this project. The technical description above is not a claim that Slither permits this use.

## License

No license has been selected. Add a `LICENSE` file with terms you choose before publishing if you want to grant others permission to copy, modify, or redistribute your code.
