# Festival themes

Festival themes come from one file on the website: `public/theme/current.json`, served at
https://karmaverse.earth/theme/current.json. The apps (from iOS 1.0.2 / Android versionCode 15)
and the website both read it, so a new theme needs no app release.

## Add a theme

1. Put images (if any) in `public/theme/<theme-id>/`.
2. Add an entry to `themes` in `current.json` with `"enabled": false`.
3. Push to the website. Check it with the preview link (below) on the website and in the app.
4. Set `"enabled": true` and push. It shows from `start` to `end` by itself.

The app reads the file when it opens and when it comes back to the foreground, and keeps the last
copy for offline use. To switch everything off at once, set the top-level `"enabled": false`.

## Preview

- Website: `https://karmaverse.earth/?theme=<id>` (`?theme=auto` to go back to the dates,
  `?theme=off` for no theme). Kept for the browser tab.
- App: open `https://karmaverse.earth/Dashboard?theme=<id>` on the phone; it opens the app.
  Works for themes with `"enabled": false` too.

## Fields

| Field | Meaning |
|---|---|
| `id` | Letters, numbers and dashes, e.g. `christmas-2026`. |
| `enabled` | `false` = draft, only visible with the preview link. |
| `name` | Shown in text such as "including the Christmas 2X bonus". |
| `start`, `end` | `"2026-12-20"` or `"2026-12-20T18:00"` (IST). The theme ends at `end`. |
| `header.colors` | 2–4 colours for the header gradient. Must be dark: header text is white. |
| `header.watermark` | Large faint words drifting behind the header. |
| `header.image`, `header.imageOpacity` | Picture behind the header (`/theme/...` or https), opacity 0–1 (default 0.35). |
| `accent`, `onAccent` | Accent colour (ticker, chips, buttons) and the text colour on it. |
| `darkColors` | Optional dark-mode overrides: `bg`, `surface`, `surfaceAlt`, `text`, `textMuted`, `textFaint`, `border`, `borderStrong`, `primarySoft`, `successSoft`, `inputBg`. |
| `ticker` | Up to 6 short lines that scroll under the header. |
| `banner` | Home banner. `layout`: `card` (title, subtitle, image, colors, textColor, cta, target) or `receipt` (title, date, lines, stamp, stampCenter, cta, target). |
| `banner.target` | Screen the button opens: SchedulePickup, Wallet, Quiz, Referral, Store, Orders, KnowledgeHub, Redeem, Profile. |
| `scheduleNote` | Strip on Schedule pickup. |
| `coinMultiplier` | e.g. `2` shows 2X on estimates. Display only: the backend must turn on the real offer for the same dates. |
| `effect` | `type`: snow, coins, confetti, petals, lights, fireworks. `strength`: light, normal, heavy. Plays once over Home and quietly in headers. |
| `header.scene` | `night`: built-in night sky with stars behind the header. |
| `header.ground` | Along the bottom of the night scene: `village` (snowy houses and trees, default), `city` (skyline with lit windows) or `none`. |
| `header.moon`, `header.lights` | `false` hides the moon (Home only) or the fairy lights. Both on by default. |
| `figures.header`, `figures.success`, `figures.landing` | What stands in each slot: on the Home header, on the "Pickup scheduled!" screen, beside the website landing headline. `"snowman"`, `"tree"`, `{ "image": "/theme/<id>/<file>.png" }` (transparent PNG, portrait 3:4) or `{ "text": "2027" }` (glowing gold sign, up to 14 characters). `"snowman": true` fills all three with the snowman. |
| `backdrop` | Background behind Home, between the header and the footer: `snow`, `fireworks`, `confetti`, `petals`, `gulal` or `coins`. |
| `backdropColors` | Up to 8 colours for the backdrop's particles. Leave out for the built-in palette. |
| `flyby` | Crosses the Home header once a day: `sleigh` (built-in), or `{ "image": "/theme/<id>/<file>.png" }` (transparent PNG, landscape about 8:3). |
| `snowCaps` | `true` puts snow on top of themed cards. |
| `tree` | `true` shows the built-in Christmas tree: a winter scene at the end of Home, beside the snowman on the pickup-booked screen and on the website landing hero (wide screens). |
| `banner.figure` | Cut-out picture on the right of a `card` banner. |
| `logo` | In-app logo on the login screen. |
| `appIcon` | Home-screen icon: `christmas` or `newyear` (built into iOS 1.0.2 / Android versionCode 15). Leave it out for the normal icon. A new icon needs an app release. |
| `landing` | Website landing hero: eyebrow, headline, headlineAccent, sub, cta, badge `{ big, label, sub, ring }`. |

Unknown fields are ignored. A broken file or a bad entry is skipped and the app looks normal.

## Redeem note on Home

`notices.redeem` at the top of the file controls the "Redemption opens 31 December" note on Home, its one-time popup and the note after a redeem request. No app release needed.

| Field | What it does |
|---|---|
| `show` | `false` hides the note and the popup, `true` shows them. |
| `title` | Popup title. |
| `banner` | Text of the note on Home and on the redeem success screen. |
| `popup` | Popup text. `\n\n` starts a new paragraph. |

Any field left out keeps the app's own text. With no `notices.redeem` at all, the note shows until 31 December 2026.

## App icons

The festival icons are built into the app (`assets/app-icons/`, `expo-alternate-app-icons` in
`app.json`). Style: the normal icon with one festive touch (Santa hat, party hat), so it is still
easy to recognise: Christmas (snowy night, Santa hat), NewYear (midnight fireworks), Holi (gulal on
green). Use the name in the theme file's `appIcon`. Files: a 1024×1024 PNG for iOS with no
transparency, and for Android a transparent foreground (`<name>-android.png`, logo at the size of
`assets/adaptive-icon.png`) plus a background layer (`<name>-android-bg.png`).

- iPhone changes the icon while the app is open and shows a system message; this can't be hidden.
- Android changes it when the user leaves the app. Some launchers take a moment or move the icon.
- When the theme ends, or `appIcon` is removed, the app goes back to the normal icon.
- To add an icon: add the images, add an entry in `app.json`, add the name to
  `BUILT_IN_APP_ICONS` in `src/theme/appIcon.ts`, and release the app.
