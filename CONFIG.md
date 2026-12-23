# Project configuration

`config.json` is published with the project, so every visitor reads the same setting. Change it in the builder and publish. Open pages pick up a change within about 15 seconds.

## `cornerButtonMode`

What sits in the lower-right corner.

- `"passport"` (default): hides the Websim button and shows the A to Zenith Passport badge, which signs visitors in. Until the Passport SDK loads, the page shows the Websim button.
- `"websim"`: the standard Websim button.
- `"hidden"`: hides the Websim button and leaves the corner empty.
