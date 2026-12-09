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
| `header.scene` | `night`: built-in moonlit sky, fairy lights and snowy village behind the header. |
| `flyby` | `sleigh`: Santa's sleigh crosses the Home header once a day. |
| `snowCaps` | `true` puts snow on top of themed cards. |
| `snowman` | `true` shows the built-in snowman on the Home header, the website landing hero and the pickup-booked screen. |
| `tree` | `true` shows the built-in Christmas tree: a winter scene at the end of Home, beside the snowman on the pickup-booked screen and on the website landing hero (wide screens). |
| `backdrop` | `snow`: falling snow behind the Home page, between the header and the footer. |
| `banner.figure` | Cut-out picture on the right of a `card` banner. |
| `logo` | In-app logo on the login screen. |
| `appIcon` | Home-screen icon: `christmas` or `newyear` (built into iOS 1.0.2 / Android versionCode 15). Leave it out for the normal icon. A new icon needs an app release. |
| `landing` | Website landing hero: eyebrow, headline, headlineAccent, sub, cta, badge `{ big, label, sub, ring }`. |

Unknown fields are ignored. A broken file or a bad entry is skipped and the app looks normal.

## App icons

The festival icons are built into the app (`assets/app-icons/`, `expo-alternate-app-icons` in
`app.json`). Style: the normal icon with one festive touch (Santa hat, party hat), so it is still
easy to recognise. The current ones are placeholders until the designer's icons arrive
(1024×1024 PNG for iOS with no transparency; for Android a transparent foreground with the logo
at the same size as `assets/adaptive-icon.png`).

- iPhone changes the icon while the app is open and shows a system message; this can't be hidden.
- Android changes it when the user leaves the app. Some launchers take a moment or move the icon.
- When the theme ends, or `appIcon` is removed, the app goes back to the normal icon.
- To add an icon: add the images, add an entry in `app.json`, add the name to
  `BUILT_IN_APP_ICONS` in `src/theme/appIcon.ts`, and release the app.
