# EventHub Communities: architecture

**Status:** proposal, 15 Dec 2026
**Scope:** add a **Community** layer to EventHub so housing societies (and later college clubs, offices and NGOs) can take part in events as a team. Also bring EventHub into the **Android and iOS apps** with the same features as the website.

---

## 1. Where we are today

EventHub is live at karmaverse.earth/events. Its backend is Google Sheets plus Apps Script (`eventhub-sheets/`).

```mermaid
flowchart LR
  W[karmaverse.earth<br/>Expo web build] -->|GET public / POST with token| AS[Apps Script web app<br/>EventHub]
  AS --> SH[(Google Sheet<br/>12 tabs)]
  AS --> DR[Drive<br/>photos, banners, certificates]
  AS --> GM[Gmail<br/>MailQueue]
  AS -->|checks login, pickups| API[api.karmaverse.earth<br/>main backend]
  N[Android / iOS app] -. no Events entry point .-> AS
```

**Works today:**
- Individual participants: register, submit daily tasks (text, photo or link), get reviewed, earn points, appear on the leaderboard and receive a certificate.
- One sheet holds every event. The admin dashboard is at `/admin/events`.
- The screens in `src/screens/events/` are React Native, so they can already run on Android and iOS.

**Gaps on mobile:**

| Gap | Where |
|---|---|
| The native app has no way to reach Events. The native tabs are Dashboard, Orders, Wallet and Store. | `src/navigation/TabNavigator.tsx` |
| The photo step uses browser `File` APIs, so on mobile it opens the website instead. | `pickImageFile`, `compressImage` in `src/services/eventhub.ts`; `ParticipateScreen.tsx:311` |
| Certificate download is browser-only. | `downloadBase64` in `eventhub.ts` |
| The answer cache uses `localStorage`, which is web-only. | `eventhub.ts:68` |
| `/events` links don't open the app. | `app.json` intentFilters; `public/.well-known/apple-app-site-association` |
| There are no event push notifications. | Not built |

---

## 2. What "Community" means

> **Assumption:** "society" means a **residential housing society or RWA** (for example, "DLF Park Place, Sector 54"). The model is generic. A college eco-club, a company office or an NGO uses the same structure with a different `Type`.

| Concept | Meaning |
|---|---|
| **Community** | A group that exists across events. It has a name, type, city and locality, a captain and members. |
| **Captain / Co-captain** | Created the community, or was promoted. Approves members, enrols the community in events and submits community tasks. Cannot review submissions. |
| **Member** | A KarmaVerse user who joined with an invite code or link, and was approved where the community requires it. |
| **Community entry** | A community taking part in one event. |
| **Individual task** | Today's tasks. Points go to the person, and also count towards their community. |
| **Community task** *(new)* | A task the whole society does, such as "Run a collection drive with 25 households" or "Set up a compost pit". The captain submits it, the team reviews it, and its points go to the community pool only. |
| **Community wall** *(new)* | A feed of **approved** submissions whose authors chose to share them, with "cheers" reactions. |

**Main rule:** a user can belong to several communities, but **each event registration is locked to one community**. People can't move between societies mid-event to boost a score. Only an admin can move someone.

---

## 3. Target architecture

The backend stays on Sheets plus Apps Script: no new server and no new monthly cost. Apps on all three platforms call the same API.

```mermaid
flowchart LR
  subgraph Clients [One Expo codebase]
    WEB[Web<br/>karmaverse.earth]
    AND[Android app]
    IOS[iOS app]
  end
  WEB & AND & IOS -->|same JSON API| AS[EventHub Apps Script]
  AS --> SH[(Sheet: existing tabs<br/>+ Communities, CommunityMembers,<br/>CommunityEntries, Cheers, Reports)]
  AS --> DR[Drive]
  AS --> GM[Gmail]
  AS -->|auth, pickups| API[api.karmaverse.earth]
  AS -->|push: approved, task opens,<br/>join request, rank change| API
  API -->|FCM / APNs| AND & IOS
```

### Why it stays on Sheets for now
- The team already runs EventHub from the sheet and `/admin/events`.
- One society event in Gurugram, with roughly 100 societies × 50 active members, is about 5,000 participants. That is well inside the tested limits (section 9).
- The API contract (`action` name → JSON) is the boundary. When we outgrow Sheets, we swap the backend and **no app screen changes**.

---

## 4. Data model (Sheet changes)

New tabs are created by `setupEventHub()` (Setup.gs is "repair-safe": it adds missing tabs and columns without touching data). As today, the script finds columns by header text.

### 4.1 New tabs

**Communities**: one row per community, across all events.

| Column | Notes |
|---|---|
| Community ID | `CM-xxxxxx`, stored as text |
| Slug | Used in the URL: `/communities/<slug>` |
| Name | "DLF Park Place" |
| Type | `residential_society` \| `college_society` \| `workplace` \| `ngo` \| `other` |
| City, Locality | Public |
| Address | **Private**. For verification only. |
| Households | Size the captain claims. Shown as a range only. |
| Captain user ID, Captain name, Captain phone | Phone is **private** |
| Join mode | `code` (anyone with the code) \| `approval` (code, then the captain approves). Default for societies: `approval`. |
| Join code | 6 characters, can be regenerated |
| Status | `pending` → `verified` \| `rejected` \| `suspended` |
| Verified by, Verified at, Verification note | Team only |
| Logo URL | Optional. Stored in Drive like banners. |
| Created at, Updated at | |

**CommunityMembers**

| Column | Notes |
|---|---|
| Community ID, User ID, Name | |
| Role | `captain` \| `co_captain` \| `member` |
| Status | `pending` \| `active` \| `removed` \| `left` |
| Unit | Optional flat or tower. **Captain only**, never public. |
| Joined at, Approved by | |

**CommunityEntries**: a community taking part in one event.

| Column | Notes |
|---|---|
| Entry ID, Event ID, Community ID | |
| Status | `active` \| `disqualified` |
| Enrolled at, Enrolled by | |

**Cheers**: one row per user per wall post. Columns: At, Submission ID, User ID.

**Reports**: At, Report ID, Target type (`post` \| `community` \| `user`), Target ID, Reporter user ID, Reason, Status (`open` \| `actioned` \| `dismissed`), Handled by.

**Devices** *(only if we choose push option B in section 7)*: User ID, Push token, Platform, Updated at, Active.

### 4.2 New columns on existing tabs

| Tab | New columns | Why |
|---|---|---|
| **Events** | `Participation mode` (`individual` \| `community` \| `both`), `Community types` (comma list), `Min members to rank` (default 5), `Community wall` (✔), `Require community` (✔ = you must join a community to register) | Each event chooses whether societies take part |
| **Tasks** | `Scope` (`individual` \| `community`) | Community tasks are submitted by captains |
| **Registrations** | `Community ID` | Locked at registration (see the main rule in section 2) |
| **Submissions** | `Community ID`, `Share to wall` (participant opts in), `Wall hidden` (✔ by captain or admin), `Cheers` (cached count) | Feeds the wall |
| **PointsLedger** | `Community ID` | Stamped on **every** row, individual or community, so community totals are a simple sum |
| **Leaderboard** | `Community ID` | New scopes: `community`, `community_avg` |
| **Certificates** | `Community ID` | Community certificates (phase 3) |

Existing rows keep a blank `Community ID`. They stay valid individual entries.

---

## 5. Scoring

Points come only from the ledger, exactly as today. Nothing new is trusted from the client.

```
Member points      = each registered member's event points (existing rules: task + quality + pickup bonus)
Community pool     = points from approved community tasks (ledger rows with Community ID set and User ID blank)
Society total      = Σ member points + community pool
Active members     = registered members with ≥ 1 approved submission
Society average    = Society total ÷ max(Active members, Min members to rank)
```

**Two community boards**, so a 1,000-flat society doesn't always beat a 60-flat one:
1. **Top societies** ranks by total ("biggest impact").
2. **Most engaged** ranks by average ("best participation").

**Rules:**
- Only `verified` communities with ≥ `Min members to rank` active members appear on public boards. Others see "Your society needs N more active members to rank".
- Community task points are capped per task (the existing `Points` + `Quality max`).
- Ties go to the community that reached the total first. This is the same rule as for individuals.
- These are built in the existing 5-minute leaderboard trigger (`Leaderboard.gs`), so there is no extra load per request.

**Pickup tie-in (phase 3):** a society collection drive becomes one bulk pickup booking made by the captain. `pickup.verify` already reads the user's completed bookings from `api.karmaverse.earth`. Extend it to credit a community task when the booking is a bulk pickup within the event dates.

---

## 6. API additions

Same convention as today: GET for public data, POST with `token` in the body for everything else. Every write keeps the script lock, the 20-writes-per-minute rate limit and the AuditLog.

| Who | New actions |
|---|---|
| **Anyone (GET, cached 60 s)** | `communities.list` (`event`, `city`, `type`, `q`, `page`), `community.get` (`slug`: public profile, member count, rank, recent wall), `wall.get` (`event`, `community`, `page`), and `leaderboard.get` with `scope=community\|community_avg` |
| **Logged in** | `community.create` (lands as `pending`), `community.join` (`code`), `community.leave`, `community.mine`, `wall.cheer` / `wall.uncheer`, `report.create`, `device.register` (option B only). Changes to `register`: optional `communityId` (must be an active member and the community entered in the event). Changes to `submission.create`: optional `shareToWall`. |
| **Captain / co-captain** (checked per call against CommunityMembers) | `community.members`, `community.member.update` (approve, remove, promote), `community.update` (name, logo, join mode, regenerate code), `community.enroll` (enter an event), `community.submit` (community-scope tasks only), `wall.hide` (own community only) |
| **Reviewer** | `admin.queue` also shows community-task submissions, tagged with the community name |
| **Admin / owner** | `admin.communities` (list and filter by status), `admin.community.verify` / `reject` / `suspend` / `merge`, `admin.community.member.move` (move a registration between communities, reason required), `admin.reports`, `admin.report.resolve`, `admin.wall.hide` |

**Who can see what:**

| Field | Public | Member | Captain | Team |
|---|---|---|---|---|
| Community name, type, city, locality, member count, points, rank | ✔ | ✔ | ✔ | ✔ |
| Member names as "Priya S." | wall only | ✔ | ✔ | ✔ |
| Member email, phone, unit | ✘ | ✘ | unit only | ✔ |
| Captain phone, address | ✘ | ✘ | own | ✔ |

---

## 7. Mobile (Android + iOS)

There is **one codebase**. The existing event screens become fully native, then the community screens are added once and appear on web, Android and iOS together. Admin screens stay web-only.

### 7.1 Navigation

```
Native tabs:  Dashboard | Orders | Events | Wallet | (Store)
Events stack: EventsList → EventDetail → Participate → Leaderboard (Individuals | Societies)
                                       └→ Register (pick your society)
              MyEvents
              Communities → CommunityDetail (About | Leaderboard | Wall)
                          → CreateCommunity → "Pending verification"
                          → JoinCommunity (code / scanned QR / link)
                          → CaptainHome (Members & requests | Enrol in event | Community tasks | Invite)
```

Add an **"Events & Challenges" card on the Dashboard** as well, for users who don't explore tabs.

### 7.2 Native work items

| # | Item | How |
|---|---|---|
| M1 | Photo proof from camera or gallery | `expo-image-picker` + `expo-image-manipulator` (resize to 1600 px, JPEG 0.7, base64), in a `eventhub.native.ts` helper with the same signature as `pickImageFile` / `compressImage`. Remove the "open website" fallback in `ParticipateScreen`. The backend already accepts base64 and checks the bytes. |
| M2 | Certificate download | `expo-file-system` (write base64) + `expo-sharing` (save or share the PDF) |
| M3 | Answer cache | Replace `localStorage` with an AsyncStorage adapter on native (same 6 h policy) |
| M4 | Deep links | Add `/events`, `/my-events`, `/communities`, `/c/` to Android `intentFilters` in `app.json` **and** to `public/.well-known/apple-app-site-association`. A society invite link `karmaverse.earth/c/<code>` opens the app straight on JoinCommunity. |
| M5 | Invites | RN `Share` for the link, plus a QR code on CaptainHome (`react-native-qrcode-svg`) for printing on society notice boards and lift posters |
| M6 | Push notifications | The app already registers **device** (FCM/APNs) tokens with the main backend (`src/utils/notifications.ts`). **Option A (recommended):** the main backend adds `POST /internal/notify {userIds, title, body, link}`, protected by a shared secret held in Script Properties, and Apps Script calls it. **Option B:** Apps Script stores tokens in a Devices tab and sends with FCM HTTP v1 using a service-account key. iOS goes through FCM once the APNs key is uploaded to Firebase. |
| M7 | Logged-out and slow states | Event list and community pages are public: show them logged out and ask for login only at Register or Join. Apps Script takes about 2 s, so show cached data immediately. |
| M8 | iOS permission strings | `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription` in `app.json` → `ios.infoPlist` (needed for M1, or the build is rejected) |

**Push triggers:** submission approved or rejected; today's task is open (daily trigger at 9 am IST); your society moved up or down a rank; a join request is waiting (to the captain); your society was verified.

### 7.3 App Store and Play Store requirements

These matter **because the community wall is user-generated content**.

| Requirement | Our design |
|---|---|
| Apple 1.2 / Play UGC policy: filter objectionable content | The wall shows **only submissions the team has approved**, and the author must opt in |
| A way to report content | "Report" on every post and community → **Reports** tab. Auto-hide after 3 open reports until the team reviews it. |
| A way to block abusive users | "Hide posts from this person", stored on the device and filtered by the app |
| Published contact info | Already in the app (About / Feedback) |
| Apple 5.3, contests | Each event shows its Rules and the line "Apple and Google are not sponsors of this event". Registration is free. |
| Account deletion (Apple 5.1.1(v)) | The existing data-deletion flow must also remove or anonymise the user's EventHub rows (Registrations, Submissions, CommunityMembers, Cheers). Add an `admin.user.erase` action. |
| Privacy labels / Data safety | Add "Photos" and "User content". Not used for tracking. |

### 7.4 iOS-specific dependencies

The Apple Team ID (`CV8MF74KTR`) is already in the AASA file. EventHub on iOS still ships only as part of the iOS app as a whole. The blockers in `iOS-SETUP.md` (GoogleService-Info.plist, APNs key, Mappls iOS) apply to the app, not to this feature. Plan to ship to **Android first, then iOS TestFlight**, from the same build.

---

## 8. Safety, privacy and anti-gaming

- **Fake or duplicate societies:** new communities are `pending` and hidden from public boards. The team verifies them with a call to the captain, plus an RWA letter, a notice-board photo or similar. "Create" first searches existing names in the same locality. Admins can **merge** duplicates.
- **Outsiders joining a society:** societies default to `approval` join mode. Captains see name plus optional unit. Codes can be regenerated.
- **Point farming:** registration is locked to one community. Captains can't review anything. The existing rate limit and one-active-submission-per-task rules still apply. Community-task points are capped. Every admin move is logged.
- **Captain leaves or misbehaves:** a captain can promote a co-captain before leaving. Admins can reassign the captain or suspend the community.
- **Minors (DPDP Act 2023):** housing-society events will attract children. For v1, registration requires an 18+ confirmation. Children's activities are submitted by a parent's account. Revisit if we want child accounts, because that needs verifiable parental consent.
- **Marketing copy:** rewards are described as KarmaCoins and sustainable gestures. Never cash, and never "Gurugram-only".

---

## 9. Limits and when to move off Sheets

| Load | Fine on Sheets? |
|---|---|
| ≤ 20,000 participants per event | Yes (current tested ceiling) |
| Wall reads | Yes. Public, cached 60 s, paginated. |
| Cheers | Yes for normal use. Each cheer is a locked write, so a viral moment could produce "busy, try again" messages. |
| Comments, chat, live counters | **No**. Deliberately not in this design. |

**Move to a database** (MongoDB via the main backend) when **any** of these happens:
- more than 20,000 participants in one event;
- the team wants comments or chat on the wall;
- "We are very busy" errors appear in more than 1% of writes.

Because clients only know `action` names, the migration happens behind `src/services/eventhub.ts` and no screen changes.

---

## 10. Delivery plan

| Phase | What ships | Rough size |
|---|---|---|
| **0: EventHub in the apps** | M1–M4, M7, M8, Events tab plus Dashboard card. Android release, iOS TestFlight. | ~1 week |
| **1: Communities core** | New tabs and columns, create / verify / join / approve, register with a community, Societies leaderboards (total and average), CaptainHome, invite link and QR, admin Communities screen, tests in `eventhub-sheets/tests` | ~2 weeks |
| **2: Engagement** | Community tasks, community wall, cheers, report and block, push notifications (M6), erase-user action | ~1.5 weeks |
| **3: Society drives** | Bulk-pickup verification for community tasks, community certificates, a season league across events | later |

**Definition of done for each phase:** `npm test` in `eventhub-sheets` is green with new tests for every new action and permission; tested on a real Android phone and an iPhone via TestFlight; deployed as a **new version of the same web-app deployment** so the URL doesn't change; and the AuditLog shows the actions.

### Files touched

| Area | Files |
|---|---|
| Backend | `apps-script/Config.gs` (tabs and columns), `Setup.gs`, `Main.gs` (routes), **new** `Communities.gs`, `Wall.gs`; `Registrations.gs`, `Submissions.gs`, `Points.gs`, `Leaderboard.gs`, `Admin.gs` |
| Client service | `src/services/eventhub.ts` (+ new `eventhub.native.ts` for image, file and cache helpers) |
| Screens | `src/screens/events/*` (Register picks a community, Leaderboard tab for societies, share-to-wall toggle); **new** `src/screens/communities/*` |
| Navigation | `TabNavigator.tsx` (native Events tab), `RootNavigator.tsx` (`EVENTHUB_LINKS` + community routes), `netlify.toml` redirects |
| Config | `app.json` (intentFilters, iOS permission strings), `public/.well-known/apple-app-site-association`, `package.json` (image-picker, image-manipulator, file-system, sharing, qrcode-svg) |

---

## 11. Decisions needed

1. **Who counts as a community:** housing societies only for the first event, or also college clubs and offices? (The model supports all of them. This only decides what we allow and verify at launch.)
2. **Native tab:** replace the "coming soon" **Store** tab with **Events**, or add a 5th tab?
3. **Push:** option A (main backend adds a notify endpoint, needs the backend developer) or option B (Apps Script sends through FCM itself)?
4. **Verification bar:** what proof makes a society `verified`: a call to the captain only, or an RWA letter or notice-board photo as well?
5. **First society event:** which campaign, and when? That date sets the deadline for phases 0–1.
