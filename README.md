# Phaser game template

Versioned starter used when the platform creates a game repository. It contains the mandatory guest/login entry, `ms-web-sdk@0.4.29` adapter, activity context, JSON save adapter and a deterministic Phaser validation game. Games do not contain a platform server.

This build ships a classic **俄罗斯方块 (Tetris)** game: 10×20 board, 7-bag randomizer, SRS rotation with wall kicks, soft/hard drop, one-slot hold, three next previews, and 100/300/500/800 × level line scoring. Gameplay values live in `src/game/domain/tetrisConfig.ts`; pure rules are unit-tested from `src/game/domain/tetris.ts`.

The activity URL must identify `game_id`, `activity_id` and `release_id` in the query string or in a `/games/<game_id>/activities/<activity_id>/` path plus `release_id`. The first business screen is always the guest/login choice. Guest progress stays in memory and never calls the save API.

## Standard activity signals

Every save includes a schema v3 `last_run` object: `completed`, `value`,
`secondary_value`, and `achieved_at`. `leaderboard` remains the player's
lifetime best for the permanent base save, while `last_run` records the result
of the most recently completed run even when it does not beat the lifetime
best. The platform uses post-participation completed runs to build each
activity score from zero; pre-activity lifetime scores never seed an activity
leaderboard.

Every save also includes a `daily` object using Asia/Shanghai: `period_date`, `participated`, `completed_runs`, `play_seconds`, and `primary_progress`. `game.manifest.json.reward_targets` declares the ranking reward period and daily task presets, and `contract/daily-task-cases.json` proves their conditions. `npm run contract:check` rejects missing fields, invalid task declarations, or fixture mismatches. Business users select a declared task preset rather than entering schema paths.

For this Tetris build, `leaderboard.value` is the best single-run score and `leaderboard.secondary_value` is the duration of that run in milliseconds (ascending tie-break). `daily.primary_progress` accumulates lines cleared today; `state.total_stars` keeps the lifetime cleared-line count because the schema field names are fixed by the platform.

The top bar exposes an explicit **活动中心** after formal login. It contains
total ranking, my result, my rewards, and physical-award address tabs. Guest
and preview modes remain unable to view formal rankings or rewards.

## Gameplay viewport invariant

Entry, login and reward screens remain readable card layouts. Once the player enters `#game-view`, gameplay must own the entire browser viewport: `#game-view`, `#game`, and the Phaser canvas are `100vw × 100dvh` with no max-width card. HUD, progress and exit controls are safe-area overlays.

Phaser uses `Scale.RESIZE`; scenes must use `this.scale.width/height` and handle resize/orientation changes. The official release gate includes `game-fullscreen` and fails if the game view or canvas is smaller than the viewport by more than 2 px, if body scrolling is not locked, or if the gameplay screen is nested in the old card container.

```sh
npm ci
npm run typecheck
npm run test:unit
npm run build
```

The platform copies only regular, non-hidden files from this directory into the game repository during initialization. `schema/save.schema.json` and `rules/ruleset.json` are registered by the platform before an activity is created; the runtime uses the activity response rather than trusting URL-provided versions.
