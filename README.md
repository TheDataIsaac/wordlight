# Wordlight
Wordlight · Church Media: scripture, songs, slides and graphics for church services, with outputs for OBS and screens.

## Web studio

Open [Wordlight](https://wordlight.isaacjoresanya.com). To host your own copy, see [deploy/hetzner](deploy/hetzner/README.md).

- No ChatGPT login and no account. Shows are saved in your browser on that computer; use **Export library** and
  **Import shows** to back them up or move them to another computer or browser.
- The browser needs internet to open the site and for online Bible versions. For services without internet, use
  the portable package below, which runs on the computer itself.
- OBS outputs, the FreeShow song library and installed Bibles need the Wordlight companion running on the
  presentation laptop. To use them from the web studio, add `https://wordlight.isaacjoresanya.com` to the
  companion's `WORDLIGHT_BRIDGE_ORIGINS` (keep any origins already there), restart the companion, and enter the
  pairing code from the local studio under **OBS & screens** on the site. The browser may ask to allow access to
  devices on the local network; allow it. [deploy/hetzner](deploy/hetzner/README.md#pairing-the-companion-with-a-hosted-studio)
  shows how to set the variable.
- The phone remote works on the local Wi-Fi with the companion, not through the public site.

## Start on Windows
Wordlight runs on your own computer. It needs no account, sign-in or online service to start; the internet is used only for online Bible lookups.

**Install (recommended, no administrator rights needed):** open PowerShell (press the Windows key, type PowerShell, press Enter), paste this line and press Enter:

```powershell
irm https://github.com/TheDataIsaac/wordlight/releases/latest/download/install.ps1 | iex
```

It downloads the newest Windows package, checks it against the release's `SHA256SUMS.txt`, installs it in `%LOCALAPPDATA%\Programs\Wordlight`, adds **Wordlight** and **Stop Wordlight** to the Desktop and the Start menu, and starts it. Running it again updates an installed copy (it stops Wordlight first and puts the old copy back if anything fails). Without PowerShell: download the portable ZIP below, right-click it, **Extract All**, and double-click **Install Wordlight** in the extracted folder; it does the same from there. Shows and settings stay in `%LOCALAPPDATA%\Wordlight\data` either way.

**Portable package (no Node.js or git needed):** download `Wordlight-portable-<version>-win-x64.zip` from https://github.com/TheDataIsaac/wordlight/releases/latest, extract it (for example to the Desktop) and double-click **Start Wordlight**. It starts Wordlight in the background with the same crash recovery as Start Wordlight.cmd (see below) and opens it in a window; double-clicking again opens the running Wordlight instead of starting a second one. Closing the window does not stop Wordlight, so OBS outputs keep working; **Stop Wordlight** stops it. **Start with Windows** turns starting at sign-in on or off (optional). If Start does nothing (VBScript turned off, or an antivirus blocking it), the **Other ways to start** folder has the same Start and Stop as .cmd files, which show a small window. Shows, settings and installed Bibles are kept in `%LOCALAPPDATA%\Wordlight\data`, so a newer Wordlight folder can replace an older one without touching them. If Wordlight is already running, Start Wordlight opens it; if another program uses port 18765, it says so and stops nothing.

**From source:** `git clone https://github.com/TheDataIsaac/wordlight.git`, then with Node.js 20.12 or newer double-click **Start Wordlight.cmd** (or run `node server.mjs --open` on Mac or Linux, without crash recovery). The studio opens at http://127.0.0.1:18765. No npm install or API key is needed. See [Start and crash recovery](#start-and-crash-recovery-windows-from-source). To build the portable ZIP: `node tools/build-portable.mjs` (downloads the official Node.js runtime, checked against nodejs.org's SHA256SUMS, and the open Bible packs into build/). `node tools/build-companion-zip.mjs` rebuilds `dist/wordlight-obs-companion.zip` from the current commit. Tests: `npm test`.

### What it needs
Windows 10 or 11 (64-bit). Measured over a 3-hour rehearsal on a Core i5-1135G7 laptop recording 1080p30 in OBS (Intel Quick Sync) with Wordlight's three OBS pages and a slide every 6 seconds:

- Wordlight itself: about 130-150 MB of memory, and almost no processor time between sends. A send reaches the screen in about 7 ms.
- Wordlight's pages in OBS: about 0.4-0.5 GB, in OBS's own browser processes.
- Verse listening, only while it is on: about 0.8 GB more and half of one processor core.

8 GB of memory is enough without verse listening. With listening and OBS on an 8 GB laptop, close other programs (browsers especially) first; 16 GB leaves room to spare.

### Updates (portable package)
**Settings → Updates** shows the version and whether a newer one is out. The package asks GitHub once a day (a minute after start, then every 24 hours); **Check now** asks at once. Nothing is downloaded or installed by itself.

- **Download update** fetches the small update file (about 0.3 MB, only the app folder), checks that the release's `SHA256SUMS.txt` is signed with Wordlight's release key and that the file matches it, then unpacks it to `update\app` inside the Wordlight folder. Nothing on screen changes. An unsigned release, a file that fails its checksum, or an update built for another Node.js runtime is refused; the last case asks for the full package instead.
- The update goes in the next time Wordlight starts: **Restart now and install** (about 10 seconds, screens keep their last slide), or Stop and Start, or a restart of the computer. Before the swap, `session.json`, `settings.json`, `remote.json` and the song index are copied to `backups\before-update-<version>-…` in the data folder. While Wordlight runs, Windows refuses to swap its folder, so an update can never happen in the middle of a service.
- The previous version is kept as `app-previous`. **Go back to …** swaps the two at the next restart; shows are not moved. If the older version cannot open shows saved by the newer one, restore `session.json` from the `before-update` backup.
- A copy run from source shows the version and what is new but does not update itself (use git pull, or a new ZIP).

### Releasing a new version (maintainers)
1. Raise `version` in `package.json` (1.1.0 → 1.2.0), commit, and run `npm run release-check` on a clean tree. It runs every test with the studio's browser tests required (it fails rather than skip them without Chrome or Edge), builds the release, then unpacks the built package into a throwaway folder, starts it on a test port and checks the studio, stage page, outputs and updater answer before stopping it.
2. `node tools/build-portable.mjs` writes `build/Wordlight-portable-<version>-win-x64.zip`, `build/Wordlight-app-<version>.zip`, `build/wordlight-obs-companion.zip`, `build/SHA256SUMS.txt` and `build/SHA256SUMS.txt.sig`. The build id is the version and commit, marked `-dirty` if anything is uncommitted.
   - The `.sig` file is the release key's signature of the checksums. Installed copies (1.2.0 and later) refuse an update without it, so someone who could replace files on the release page still could not push an update. The private key is read from `%USERPROFILE%\.wordlight-release\update-signing-key.pem` (or `WORDLIGHT_SIGNING_KEY`) and never goes in the repository; its public half is `RELEASE_KEY` in `updates.mjs`. Only the release check signs: `node tools/build-portable.mjs` run on its own (for trying a build out) says **NOT SIGNED**, as it does without the key, so a release cannot skip the tests. If the key is ever lost or leaked, make a new pair, put the new public key in `updates.mjs`, and tell churches to download the full package once.
3. Publish all five on one GitHub release tagged `v<version>`, with short notes in plain words (they appear in Settings → Updates): `gh release create v1.2.0 build/Wordlight-portable-1.2.0-win-x64.zip build/Wordlight-app-1.2.0.zip build/wordlight-obs-companion.zip build/SHA256SUMS.txt build/SHA256SUMS.txt.sig --target <full commit id> --title "Wordlight 1.2.0" --notes-file notes.md`.
4. Installed packages see it within a day. Changing `NODE_VERSION` in the build script means installed copies must download the full package once.

### Start and crash recovery (Windows, from source)
**Start Wordlight.cmd** runs `server.mjs` under a small supervisor and opens the studio. If the server dies, the supervisor starts it again after 1 s, then 2, 4 … up to 30 s between tries. Shows, the screen on air and settings are reloaded from the data folder, and open OBS pages reconnect by themselves and keep their last screen meanwhile. While the server runs, the supervisor only checks every 5 seconds that it still answers (see below).

- Running Start again opens the running Wordlight; it never starts a second server or supervisor. If a Wordlight that was started another way (for example `node server.mjs`) is already running, Start opens it and changes nothing, but that copy has no crash recovery. Run **Stop Wordlight.cmd** and then Start at a quiet moment to add it.
- **Stop Wordlight.cmd** stops Wordlight on purpose: pending saves finish and nothing restarts it. Quit from the studio is also a stop on purpose. Anything else that ends the server (a crash, Task Manager) is restarted. Closing the Start window does not stop Wordlight.
- If another program already uses the port, Start says so and exits without stopping, starting or opening anything. The supervisor makes the same check before every restart.
- Setup follows `server.mjs`: `WORDLIGHT_PORT` (default 18765) and `WORDLIGHT_DATA_DIR` (default `.wordlight-data`). Settings in `.wordlight-data\companion.env` (such as `WORDLIGHT_BRIDGE_ORIGINS`) are loaded too, like `node --env-file-if-exists`; a variable already set in the environment wins over the file. This needs Node.js 20.12 or newer, and Start says so if yours is older. `WORDLIGHT_NODE` names a `node.exe` that is not on PATH. Options: `--no-open` (do not open the studio), `--no-pause` (never wait for a key after an error), `--foreground` (run the supervisor in this window until Wordlight is stopped; for Task Scheduler, which needs a program that stays running: `Start Wordlight.cmd --foreground --no-open --no-pause`).
- Logs are in `.wordlight-data\logs`: `launcher.log` (starts, stops, crashes and restarts) and `server.log` (what the server prints). Each keeps two older copies (`.1`, `.2`) and a single run can never grow `server.log` past 5 MB. `supervisor.json` in the data folder is the supervisor's lock; delete it only if no supervisor is running.
- A server that is still running but stops answering (stuck in a loop) is noticed too: once it has run 20 seconds, the supervisor asks it `/api/health` every 5 seconds, and after 4 missed answers in a row (about 20 seconds) it ends that server and starts it again the same way.
- Not covered: if the supervisor itself is killed the server keeps running without recovery until the next Stop and Start. A power loss or sign-out needs the optional Start with Windows step or a scheduled task.

## Prepare and present
**Getting started** at the top of the local studio lists the first steps for a new church and ticks each one as it is done: Bibles installed on this computer (with install progress, or the reason one failed), the projector, OBS, importing your songs, and the phone remote (optional). Each step has a button to the place that does it. **Hide this list** removes it for good on this computer.

- In Bible, look up a reference or paste any passage, quote, or text. Set the reference and version labels.
- The version list shows **Pinned** versions first (NKJV and the Yoruba Bible until you change them), then the other built-in versions. **Versions…** opens a searchable list of about 1,250 open translations from bible.helloao.org (name, language, how many books, licence); **Use** looks one up online, a chapter at a time, and **Pin** keeps it at the top. The list is downloaded only when you open it and kept for a day. A version's short name goes on screen with its licence line; a book the version does not include is reported, never filled from another version.
- KJV, ASV, WEB and the Open Yoruba Contemporary Bible can be installed on this computer (**Install for offline use** in the Bible panel; the portable package installs them on first start). Installed versions are looked up locally with no internet; others are looked up online. NKJV comes from your own NKJV file, your API.Bible key, or online from bolls.life (see NKJV passages). To use another version, paste your own text.
- **Browse** beside the reference opens the passage picker: 66 books by section, then chapters and verses side by side. Click the first and last verse (Shift-click extends from the first), or select only a chapter to load it all, then **Load preview**, or **Send to screen** (Shift+Enter) to put it on screen straight away. Verse counts come from a built-in table (KJV numbering; OYCB where it differs), so no network request is made until you load. Recent passages are listed for one-click reloading.
- While you type a reference, matching books are suggested (English and Yoruba names, standard abbreviations such as Jn, Ps or 1 Cor, and three-letter codes such as LUK; accents are optional). Use the arrow keys and Enter, or click a book; Escape closes the list. The chapter and verse you typed are kept. References are tidied before lookup: Luke10;18–20, Lk 10:18 to 20 and Luke 10 : 18 − 20 all become Luke 10:18-20, and a reference typed without the colon works too: john 3 16, john 3.16 and 1 cor 13 4 7 become John 3:16 and 1 Corinthians 13:4-7. After a lookup from the box the cursor stays in it with the reference selected, so the next one can be typed straight away. Unknown or ambiguous books (such as Jo) and unclear ranges (such as Luke 10-11:3) show an error instead of a guess. The same rules apply to Yoruba lookups and to the NKJV paste reference.
- **Find a verse by its words.** When the preacher quotes a verse without the reference, type the words you heard in the same box, for example `all things work together for good`. Text with no numbers and two or more words is searched in the Bibles installed on this computer, offline, and the closest verses are listed under the box with the matched words in bold. Tone marks, case and punctuation don't matter, and words match on their first five letters, so `strengthens` finds `strengtheneth` and `olorun fe araye` finds the Yoruba John 3:16. Every installed version is searched, so a quote in NKJV wording is found through WEB or KJV, and the verse then loads in the version chosen for lookups. Enter loads the best match in the preview (the screen does not change). Click a verse to preview it, double-click to send it. Shift+Enter sends the best match only when it is the one verse with the typed words exactly; a closer guess, or a short quote found word for word in several verses, stops at the preview. Typing a reference closes the list. Search needs at least one installed Bible (Install for offline use).
- **Second version under each verse** (Bible panel, local studio): choose a version, for example the Yoruba OYCB under NKJV, and every verse looked up from then on carries the same verse in that version, smaller, under a thin line, with both version names in the footer and both licence lines in the credit. The preview updates at once; the screen changes at the next send. It works with **One verse per slide**; flowing text shows the first version only. A verse missing from the second version shows alone. If the second version is slow or offline, the verse goes ahead alone after 2 seconds and the studio says why. The choice is a setting shared with the phone, so verses sent from the phone carry it too. The lower third shows the first version only.
- In Words, click any word or type a phrase. Add your explanation and optional Greek/Hebrew details. You can create several word studies. Each selected word has its own highlight color, with presets and a custom color picker. Selecting more words keeps the full passage in the preview. Colors are saved with the session and sent to the presentation together. When a verse from the phone is on screen, its words are listed under **On screen now**: click one to light it up at once, and click a lit word to clear it. Highlight-only selections stay on the passage slide; a separate word-study slide appears when you add an explanation or original-language details.
- The Greek/Hebrew dictionary is a search aid, not automatic verse-to-lexicon alignment. Check an entry against the verse before using it. Dictionary senses are not all the meaning of a word in one passage.
- In Design, choose a theme, typeface, highlight color, and slide size. Turn on **Fit Bible and pasted slides to screen** to size each verse or section as large as fits inside the **Fit padding** (0–240 px inside the slide margins): short verses grow, long ones shrink. Text slides have their own **Fit to screen** and padding, which scale heading, subheading and body together. With Fit off, the sizes you set are used and only overflowing text is reduced. Saved designs keep Fit off until you turn it on.
- **Background image** (Design) puts an image behind every full-screen slide of the item: Scripture, text and song slides. Upload a PNG, JPEG or WebP; it is reduced to fit 1920 × 1080 and kept once in the companion's image store, and the item keeps only its id. **Image overlay** lays the theme's own background color over the image (0–80 %, 45 % to start), so the theme's text stays readable on light and dark themes; 0 % shows the image unchanged. A text slide with its own background color keeps that color. The lower third stays transparent. New items take the current background, and **Use this design in all items** includes it.
- Pick a slide thumbnail, then click Send to screen. Draft changes stay off the screen until you send them.
- Double-click a thumbnail to send that slide straight to the screen. A single click only previews it. In select mode, and with Ctrl, Shift or Cmd held, clicks only select.
- Live arrows move through the last deck you sent. Hide screen, beside Send to screen, clears the TV to black. Show screen restores the last sent slide. Your study stays open.
- Long passages and long explanations are split across slides.
- In pasted passages and text slide bodies, a blank line starts a new slide. A single line break stays on the same slide, several blank lines in a row make one break, and a long section still splits to fit. Looked-up verses keep the layout chosen in Bible.

## Items: the service rundown
Each song, Bible reading and presentation is its own **item** in the show. The list at the top of the left column shows the items in order, with their type, name, number of slides, and **LIVE** on the item whose slide is on screen. Choosing an item shows only its slides in the strip; the screen does not change until you send.

- **Add to show** (Songs) puts the song in a new item and selects it. **Replace song in this item** swaps the song in a Song item; Undo is under Songs.
- **Look up** (Bible) puts the passage in the open item, after any text slides there, and replaces the passage that item already had. Previous/Next verse stay in it. From a Song item, the passage goes into the item slides last went into, and a new one is made only when the show has none. **Add passage as new item** always makes one, for a second reading.
- Templates and Add text slide add slides to the open item, beside its passage if it has one. From a Song item they follow the same rule as a lookup. Blank lines in pasted text stay slides inside one item.
- An empty item is used before a new one is made. New items take the current design and word highlight styles (not word explanations).
- **Item actions** (under the list): rename, earlier, later, duplicate, remove (with Undo), **Use this design in all items** and **Use these word styles in all items** (each with Undo; the passage layout and words per slide are left alone so slide ids do not change).
- Older shows load unchanged. An item that mixes songs, Bible and text slides can be **split into items**: each song, the passage with its word studies, and each run of text slides become items, keeping every slide, its order, hidden pages and notes. Split shows how many items it will make, refuses if the slides are interleaved (it never rearranges), and can be undone until one of the new items is changed.

A show can hold up to 60 items. **Older Wordlight versions (including the web version and the stable companion until it is updated) accept at most 30**: a show with more items, saved here, will not open there. Before upgrading, back up the data folder; to go back to an older version, restore that backup rather than data saved by the newer one.

## OBS and screens (local companion)
Run the companion on the OBS computer (Start Wordlight.cmd) and work in its studio at http://127.0.0.1:18765. That studio is the controller: one Send updates every output below.

OBS Browser sources, 1920 × 1080, Local file off, Shutdown source when not visible off:
- Full screen: http://127.0.0.1:18765/?view=output&obs=1
- Lower third (transparent): http://127.0.0.1:18765/?view=lower&obs=1

**OBS & screens** in the studio shows these URLs and how many full-screen and lower-third pages are connected to the companion. That count is the companion's own connections; it does not prove that OBS or a TV is displaying them. Output pages keep their last screen if the companion stops, and reconnect on their own.

Wordlight needs no account or sign-in. To move shows from another copy of Wordlight: Export show file (or Export library) there, then Import shows here. Import adds copies and never changes the live screen.

### Web studio connection (optional pairing)
Off unless `WORDLIGHT_BRIDGE_ORIGINS` names an https site that hosts a Wordlight web studio. Then that web version can drive the companion's outputs once paired. In the local studio, **OBS & screens** shows a 12-character code; enter it in the web studio under **OBS & screens** and click Connect. The browser may ask to allow access to devices on the local network; allow it. Each Send then goes to the web presentation window and to the companion. If the companion cannot be reached, the web window still updates and a message says the OBS outputs were not updated. When it comes back, the web studio resends only a Send you made while it was away, and only if the companion has nothing newer. Pairing or reloading the web studio never changes the screen: it shows the companion's current screen instead, and follows screens sent from the local studio, the phone or another web studio at its next status check (every 5 seconds).

Once paired, the web studio also uses this computer's song library (search, open, add to a show, save to the library), its installed Bibles (KJV, ASV, WEB, OYCB and an imported NKJV) and a connected NKJV key, and its image store for background images. If the companion stops, Songs says so with **Retry** and installed versions are looked up online from the same version's online source; another version is never used instead. Removing songs or images, importing, installing Bibles and entering the API.Bible key stay in the local studio.

The bridge accepts the live screen and the song, Bible and image routes below, never shows, only from the configured site and only with the current code. **New code** in the local studio ends the old pairing. The companion still listens on 127.0.0.1 only. The pairing needs a published web version that includes this feature.

### NDI
Wordlight does not send NDI itself; OBS does, with DistroAV. Put both Browser sources in one scene that stays rendered (for example a projector of a "Wordlight NDI Engine" scene) and give each source its own Dedicated NDI output filter, such as "Wordlight Full Screen" and "Wordlight Lower Third". Keep that projector open and OBS not minimised: a source that is not being rendered can send stale frames. The lower third keeps its transparency over NDI. Check each feed on the receiving computer.

### Companion API (local)
- `GET /api/health` – app name, version and build (used by Start Wordlight to recognise a running copy).
- `POST /api/app/quit` – stop Wordlight after pending saves (used by Stop Wordlight; local and JSON only).
- `GET /api/state` – library and live screen (local tools only).
- `GET /api/events?view=output|lower` – live screen stream used by output pages.
- `GET /api/bridge/code` – pairing code and connected output counts (local studio only); `POST` makes a new code.
- `GET /api/bridge/status`, `GET /api/bridge/live` (read the current screen), `POST /api/bridge/live` – web studio bridge (allowed origin and `Authorization: Bearer <code>` required; older screens get 409).
- Through the bridge, with the same checks: `GET /api/bridge/songs`, `/songs/categories`, `/songs/item`, `POST /api/bridge/songs/library`; `GET /api/bridge/bibles`, `/bibles/passage`, `/bible/status`, `/bible/nkjv`; `GET /api/bridge/assets`, `/assets/<id>`, `POST /api/bridge/assets`. Every other route answers 404 through the bridge.
- `GET /api/bibles/search?q=…` – verses containing the typed words, from the installed Bibles (also through the bridge).
- `GET /stage` and `GET /stage/events` – the stage display page and its stream. `GET /api/stage` reads the message and the number of stage screens; `POST /api/stage` with `{"message":"…"}` sets it, an empty message clears it, and `{"hidden":true}` or `{"hidden":false}` hides or shows the current one (local studio only). On the phone remote port: `/remote/stage` and `/remote/api/stage`, after sign-in.
- `GET /api/listen` and `GET /api/listen/events` – verse listening's state and stream; `POST /api/listen/install|start|stop|clear|remove`, and `POST /api/listen/audio` with 16 kHz mono 16-bit samples as `application/octet-stream` (local studio only).
- `GET /api/remote/status`, `POST /api/remote/password|enabled|signout` – phone remote settings (local studio only).
Set `WORDLIGHT_PORT` and `WORDLIGHT_DATA_DIR` to run a separate test copy with its own data. `WORDLIGHT_REMOTE_PORT` moves the phone remote (default 18766); `WORDLIGHT_REMOTE_BIND=127.0.0.1` keeps it off the network for tests.

### Phone remote
A phone on the same Wi-Fi can run the whole service from its browser. The phone is only a controller: Wordlight on the laptop finds the text and builds the screen, and the phone receives short summaries.

- **Bible:** type a reference and tap Go, or pick the book, chapter and verse. Words with no numbers (`be still and know`) list the matching verses from the laptop's installed Bibles: tap one to pick it, then Send to live (Go picks the best match and never sends a guess). **Also show** sets the second version under each verse, shared with the studio. The colon is optional (`John 3 16`, `1 Cor 13 4 7`), and with a verse on screen a bare `17` or `14-16` means that chapter. Installed Bibles work with no internet; the others use the laptop's connection, and a failed lookup never swaps in another version. Next and Previous carry on to the following or earlier verse past the end of what is on screen.
- **Songs:** search the Wordlight and FreeShow libraries, then send any part of a song.
- **Slides:** every slide of the deck on screen, including a deck the web studio sent. A tap shows it straight away.
- **Shows:** choose a show, item and slide saved on this computer, then **Send to live**.
- **Back:** after anything sent from the phone, returns to the slide that was on screen before.
- **More:** text on screen, the timer (start, pause, reset, duration, show on screen), and the saved graphics, logo, timer, background and title card on the OBS graphics source.

New content keeps the look of what is on screen and the timer, lower third and graphics that are on air. Browsing and previews never change the screen. Every change goes through the same live state as the studio, so OBS full screen, lower third, graphics and timer stay in step. The phone cannot start OBS streaming or recording, edit shows, design, import files, change keys or the settings outside its Song settings card, or reach anything else on the companion.

**Put the local output on the projector when a phone is driving.** In the local studio, with the projector connected and set to Extend (Windows+P), click Present. It opens a full-screen window on the projector with nothing else on it, no taskbar and no cursor. It stays full screen through a reload, runs in its own Chrome or Edge window, and a hidden studio tab cannot slow it down. **Close projector window** under OBS & screens closes it, or click it and press Alt+F4. With no second screen, Present opens an ordinary window and says why. It follows every change at once. The web studio's presentation window only hears about phone changes through the studio tab's status check, every 5 seconds, and Chrome slows that check to once a minute when the tab is hidden or covered.

Turn it on in the local studio: **Phone remote**, set a password (8+ characters), then **Turn on**. The dialog shows this computer's Wi-Fi/Ethernet addresses with a QR code each (the code holds only the address, never the password). Open the address on the phone, for example `http://192.168.1.23:18766/remote`, and enter the password. Nothing to install and no account: the phone talks only to this computer.

- The remote is off until you turn it on, and has no default password. It runs on its own port (18766); the studio, files, NKJV key and settings stay on 127.0.0.1:18765.
- The password is kept only as a salted scrypt hash in `.wordlight-data/remote.json` (not in exports, `dist/` or git). A damaged file leaves the remote off until a new password is set.
- A phone stays signed in for 3 days, also when Wordlight is stopped and started again. The Phone remote dialog lists every signed-in phone (iPhone, Android phone…, its address, and when it was last used) with **Sign out** for each; changing the password, **Sign out all phones** or **Turn off** signs out every phone at once.
- The remote uses plain HTTP on the local network, so the password and the phone's sign-in travel unencrypted. Use it on the church's own Wi-Fi, not an open guest network, and sign out any phone you do not recognise. Five wrong passwords lock that phone's address for 10 minutes.
- Closing the phone or losing Wi-Fi never changes the screen. The phone reconnects by itself and shows the current screen. Next/Previous carry the screen the phone saw, so a late or repeated tap is refused instead of skipping a slide.
- VPN and virtual adapters (Tailscale, WSL, Hyper-V and similar) are not listed and are refused.
- If the phone cannot open the page: check it is on the same Wi-Fi (guest networks often keep devices apart). If Windows asks whether Node.js may communicate on networks, allow **Private networks** only, and set the Wi-Fi network to Private in Windows Settings. Wordlight does not change firewall settings.

## Stage display
A screen facing the singers or the preacher. It shows the words on screen now (sized as large as fits), the next slide, the clock, the timer while it runs or is shown, and a message from the operator. It only reads; nothing on it can change the screen.

- **Stage** in the local studio sets the message (for example `5 minutes` or `Please wrap up`): Enter or **Show on stage**. **Hide** takes it off the stage but keeps it, so **Show again** brings back the same words; **Clear message** deletes it. A new message flashes three times. Only stage screens show it; the projector, OBS and saved shows never do. It is kept until cleared or until Wordlight stops.
- On this computer, open http://127.0.0.1:18765/stage (for a monitor plugged into the laptop).
- On a tablet or phone on the same Wi-Fi, turn on the **Phone remote**, sign in on that device with its password, then open the remote address with `/stage` added, for example `http://192.168.1.23:18766/remote/stage`. The Stage dialog lists the addresses. Signing out all phones or turning the remote off closes it too.
- The timer turns amber near zero (its warning time, one minute by default) and red at zero and past it. **SCREEN HIDDEN** shows while the screen is hidden. A second Bible version shows under the verse.
- **Next slide on the stage** in the Stage dialog shows its first line, its first two lines (the default) or the whole slide.

## Verse listening
Wordlight can listen to the sermon and suggest the verse the preacher calls ("Second Corinthians chapter ten, verses three and four", "John three sixteen", or "verse nine" in the chapter already open) or reads aloud. Suggestions appear in a bar under the preview, newest first, marked **said** or **read** with how sure Wordlight is. Click one (or press **L** for the newest) to put it in the preview, double-click to send it. Nothing goes on screen by itself.

- **Listen** in the local studio. The first time, it offers a one-time download of about 475 MB: the sherpa-onnx speech engine and NVIDIA's Nemotron streaming English model. Each file is checked against a SHA-256 hash written in `listen.mjs` and kept in the data folder (`listen\`). Do it at home, not on the church connection. **Remove verse listening** in the same dialog deletes it.
- Choose the sound desk as the input (for example USB Audio CODEC), not the laptop microphone, then **Start listening**. The model takes about 15 seconds to load. Listening stops with **Stop listening**, or by itself 20 seconds after the studio stops sending sound (closed or refreshed).
- Everything runs on this computer. No sound and no words are sent anywhere.
- English speech only. The interpreter's Yoruba is heard as noise and ignored; a reference said only in Yoruba is not caught.
- The speech model runs in its own process at below-normal priority, so OBS and the screen come first. On a Core i5-1135G7 laptop it keeps about half of one processor core busy and uses about 0.8 GB of memory, all freed when listening stops; on a laptop with 8 GB, close what you don't need first.
- If the speech process stops (Windows ends programs when the computer runs out of memory), Wordlight starts it again after 5 seconds, then 30 seconds, then 2 minutes, and only once at least 1.2 GB of memory is free, so OBS keeps what it needs. The bar says what is happening. After a fourth stop within a few minutes, listening stays off and says why. If the computer is too busy to keep up, a moment of sound is skipped (the bar says so) rather than falling further behind.
- A verse read aloud is suggested only when the words heard match it clearly: verse search's score at least 1.0, ahead of the next verse by 0.25, and at least four meaningful words in common. That keeps prayer and chanting from matching verses.

**How well it works**, measured on two recorded services from this church (the 13 and 15 November 2026 convention sermons, about 110 minutes, preacher in English with a Yoruba interpreter), against careful transcripts:
- References said out loud: 22 of the transcripts' 31 mentions were matched exactly. Of the other 9, 5 were slips in the transcript itself (twice listening was the more complete, for example "John chapter eight verse thirty-two" where the transcript has "John chapter eight verse"), and 4 mentions of 3 verses were real misses, where the speech model did not hear the words clearly ("Revelation chapter twelve verse ten"). Two of those 3 verses were still suggested when they were read aloud.
- Verses read aloud: 17 suggestions, all of them correct. Some correct but thin matches are left out on purpose.
- To measure again (another sermon, a new model): `tools/listen-eval/transcribe.mjs` turns a recording into what the model hears, and `tools/listen-eval/score.mjs` compares that with a timed transcript. Both explain their arguments at the top.

## Direct TV projection
Click Present in the local studio to fill the extended display. The hosted studio opens a window to move onto the display, then click Full screen. The OBS output URLs have no buttons.

## Keys
When you are not typing in a field: Space, → or Page Down moves the live screen to the next slide, ← or Page Up to the previous one (presentation clickers send Page Up/Down), and B hides or restores the screen everywhere. Shift + Enter (or Alt + Enter) sends the preview, from any field except a multi-line box, where Shift + Enter starts a new line and Alt + Enter still sends. In the passage picker, Shift + Enter loads the chosen passage and sends it. While a song is on screen: 1–9 jump to that verse, C to the next chorus, G bridge, P pre-chorus, T tag, E ending. They act on the song that is live, never on the preview. Other keys do nothing while a dialog is open.

## Saving and backups
The local companion saves to .wordlight-data/session.json beside the app and keeps a copy in .wordlight-data/backups at most every 10 minutes: the newest 20, and the newest of each of the last 14 days. The screen on air is saved on its own in live.json, so the next slide never rewrites every show. If session.json is ever unreadable, the companion keeps it as session-damaged-….json, starts from the newest readable backup, and says so in a bar at the top of the studio.
Export show file downloads the current show with its scenes; Export library in Shows downloads every show. Import shows restores them without changing the live screen.
Browser storage is local to that browser/profile. There is no cloud account sync. The local server binds to 127.0.0.1 only.

## Internet and sources
Pasted text, saved notes, design, and local projection work offline.
Lookups in installed Bibles work offline. Other verse lookups and the dictionary need internet; previously loaded online results are cached in the browser (NKJV results are not).
The optional Google fonts load after the app starts, so a slow or missing connection never delays the studio or the screen. Until they arrive, or offline, installed fonts are used; projection uses Georgia for serif.
Installed Bibles: official VPL archives from eBible.org (KJV eng-kjv2006, ASV eng-asv, WEB engwebp, OYCB yor), converted to one file per book with the text unchanged except KJV markup ([ ] and ¶) removed for display; each install keeps the archive's own notice.
Online Bible lookup: https://bible-api.com/
Online NKJV (when there is no NKJV file or API.Bible key): https://bolls.life/, one chapter per request as its API documentation asks.
Greek/Hebrew dictionary: BDB / Thayer through https://bolls.life/ (API documentation: https://github.com/Bolls-Bible/bain/blob/master/docs/API.md)
New shows start with no word study; add one with Choose a word to study.
This app does not generate AI interpretation or infer Greek/Hebrew words from English.

## Presentation editor
**Add pictures** (under the slides, local studio) turns images into picture slides, one per image, in the order chosen: announcement flyers, slides exported from PowerPoint or Keynote as images, a welcome card. Each picture is reduced to 1920 × 1080 and kept once in the companion's image store. A picture slide shows the whole picture by default, or **Fill the screen** (edges may be cut); text typed on the slide sits over the picture, and **Remove picture** takes it off the slide but keeps it in the image library. A picture used in any show, or on screen, cannot be removed from the image library. Picture slides travel with exported shows and work in OBS, on the projector, on the phone's Slides list and on the stage display.

The Slides tab creates title, content, quote, and split-layout slides from any text. New slides start empty, and a slide without a heading or footer is listed as "Untitled slide". Mix them with Bible passages or turn off Include Bible / pasted passage for text-only decks. Each text slide has a heading, subheading, body, footer, sizes, alignment, bullets, colors, and font controls. Heading, subheading, and body support bold and italic. Select text in an editor field and use Format selected word or phrase, or use the Words tab. Every selected word or phrase has its own highlighter, underline, text-color, outline, or no-color style, with independent bold and italic. Text slide formatting is scoped to that slide. Repeated matching words within that slide share the same styling.

Duplicate, reorder, remove, and undo the most recent slide removal from Slides. Long text continues across slides; oversized text is reduced to fit. Text is escaped before rendering. Font choices use installed system fonts with fallbacks. This is a layout-based presentation editor, not a PPTX importer or free-positioned canvas.

## Live-use release rule
This app is used during live sessions. Keep development in a separate local preview. Do not push source or deploy without an explicit release request from the user. Never refresh or change the live studio or presentation as part of testing.


## Shows and verse navigation
Use **Shows** in the top bar to create, search, rename, duplicate, or remove shows. Use the **Current show** dropdown to switch quickly. Each show has independent content, styling, notes, and slide order. Existing sessions migrate into the first show. Switching or deleting a show does not change the audience output. The live bar identifies the show that was last sent.

Use **Organize slides** to select multiple items, move them earlier/later, duplicate, delete with undo, or copy them to another show. Continuation pages move as one item. Each looked-up verse is a separate organizer item; word studies and text-slide continuation pages remain grouped with their source. **Keep passage as slides** makes independent editable copies so one show can include several scriptures. **Delete slide** is visible above the thumbnails; The selected verse can be deleted without removing the other verses in the range. **Duplicate slide** is beside it, and duplication is also available for selections in the organizer. Undo applies to the most recent deletion and is reset when switching shows or closing/reopening the organizer.

**Previous verse** and **Next verse** appear in Bible and above a Bible preview. They follow the loaded reference, cross chapter/book boundaries, and use the selected passage's translation. Ranges and chapters create one slide per verse with its own reference. Within the loaded range, the buttons move between verse previews; beyond its boundary, they load the adjacent verse. Verse navigation uses the selected verse. The app uses the translation's available verse sequence, including gaps. Previous and Next verse send to the screen straight away. Chosen words, explanations, colors, bold/italic, and emphasis belong to the show. Verse and translation changes preserve them exactly, including the selected word. Matching words keep their styles on new passages; absent words stay saved. Keep important passages as slides or export the show.

**Export show file** exports the current show with all of its scenes (older Wordlight versions import only its current scene). **Export library** in Shows exports every show. Import accepts both a library and older session files, appending independent copies without overwriting existing shows. Local saves include the whole library; hosted saves remain local to the browser/profile, with no cloud synchronization. Up to 100 shows and 200 text slides per show are supported. Storage-quota failures are reported so the library can be exported. Export files carry the images their shows use (up to 200) and are limited to 250 MB, the same for export and import; the local save API accepts up to 25 MB.

Validation: core/model tests cover migration, independent copies, bulk ordering/deletion, live snapshots, verse ranges and chapter/book boundaries, saved Bible notes, and existing formatting. Browser QA is performed only on a separate local preview. Production studio/output windows are never refreshed during development.


## Timer overlay
Click **Timer** above the preview. Choose a mode, then apply settings:
- **Countdown**: a duration in minutes (decimals accepted). Start/resume, pause and reset act on the live timer.
- **Count down to a time of day**: for example 10:00 for the start of the service, on this computer's clock. It always runs; Reset finds the time again. A time set less than 6 hours after it has passed (10:00 set at 10:05) counts as today, so the screen shows the service is late; otherwise it means tomorrow (08:00 set the evening before).
- **Stopwatch**: counts up from 00:00.

**Keep counting past zero** lets a countdown run over and show how far over it is (−01:20) in red, instead of stopping at 00:00. **Warning colour in the last … seconds** (60 by default, 0 for none) turns the timer amber near zero in the studio, on the stage display and on the phone; the audience outputs only turn red, at and past zero, so a countdown on the projector looks the same as before until it ends. There is no sound alarm.

**Show the timer on** chooses where the overlay appears: **Projector and TVs** (the projector window and the Present window) and **OBS** (every `obs=1` page: full screen, lower third and the graphics timer). Untick OBS to keep a countdown off the livestream while the room still sees it; the studio's copies then mark the overlay "TV only". These boxes change the live timer straight away. For a timer only the preacher sees, use the stage display, which shows the timer whenever it runs. **Start** uses the mode and duration typed in the dialog, so typing 30 and pressing Start gives 30 minutes.

Pick one of four corners for the overlay. **Show overlay** makes it visible; **Hide overlay** removes only the timer. The audience screen's blank control hides everything, including the timer. The timer is independent of shows and continues when switching shows or sending a new deck. It uses timestamps shared with the presentation/OBS output, so both displays show the same time. Changing only position, appearance, the warning or overrun leaves it running, while changing mode, duration or time of day resets it. The phone's timer card has the same three modes. A graphics timer set to hide at zero keeps showing when the timer runs over.


## Yoruba and passage layout
The local update adds **Yorùbá · Open Yoruba Contemporary Bible (OYCB)**. Enter a full Yoruba or English book name, or its three-letter code: Luku 10:18-20, Luke 10:18-20, LUK 10, or Luku 10:42-11:2. Cross-chapter selections support up to 10 chapters per lookup. Previous/next crosses chapter and book boundaries. Downloaded chapters are cached for later lookups. This is the Open Yoruba Contemporary Bible, not the Yoruba Bible (YCE) edition.

In Bible, **Passage layout** explicitly selects **One verse per slide** or **Flowing text (split by length)**. The choice is saved per show and can be changed after loading the passage. Words and styling remain unchanged. Pasted text does not supply reliable verse boundaries and uses flowing layout; leave a blank line wherever you want a new slide.

The Yoruba text comes from AO Lab's Free Use Bible API (yor_bib), sourced from eBible.org / Biblica. Scripture copyright: Biblica® Open Yoruba Contemporary Bible™. Copyright © 2009, 2017 by Biblica, Inc. “Biblica” is a trademark registered in the United States Patent and Trademark Office by Biblica, Inc. Used with permission. The text is licensed under CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/. Source and full notice: https://ebible.org/Scriptures/details.php?id=yor and https://www.open.bible/bibles/biblica-open-yoruba-contemporary-bible-2017. Scripture credit accompanies output, saved shows, and copied text slides. Editing the text changes the credit to identify a presenter adaptation and retains the source and ShareAlike notice. This attribution concerns the Bible content, not the application source.

## Refresh and recovery
Shows save immediately in browser storage before the local server's short save delay. A recovery copy keeps the previous valid library. Damaged primary data can recover from it without silently replacing saved shows. Under storage pressure, the app discards expendable verse/dictionary caches before retrying a show save. It never clears saved shows or the live output to free cache space.

On local startup, the app compares save timestamps so a refresh immediately after typing cannot replace newer browser edits with an older disk save. A fresh browser also cannot overwrite saved disk shows with an empty default show. Save errors stay visible across rerenders. Browser storage is still tied to that browser/profile and device; deleting site data removes those saves. Export library remains the portable backup.

### NKJV passages
NKJV is never bundled. Choose **New King James Version (NKJV)** in the Bible panel and look up as usual: references, ranges, whole chapters, Browse and Previous/Next verse all work. Wordlight uses, in order:
1. **Your own NKJV file** (Import NKJV file, below), offline.
2. **Your API.Bible key**, if you connected one in the local studio.
3. Otherwise **bolls.life**, a public Bible API that needs no key ([API documentation](https://github.com/Bolls-Bible/bain/blob/master/docs/API.md)). Wordlight asks it for one chapter at a time, as its documentation requests, keeps at most 12 chapters in memory and saves none. Verse text is reduced to plain text and every slide carries the Thomas Nelson copyright line. If bolls.life cannot be reached, the lookup says so; another version is never used instead.

The line under the reference says which of these is used. **Use your own NKJV (optional)** in the Bible panel holds the file import and the API.Bible key.

Connecting an API.Bible key: paste the key from your API.Bible account and choose **Connect NKJV**. The companion checks that the account can read NKJV before it is marked ready.

- The key stays in the companion: in `.wordlight-data/api-bible.json` (not in git), or in the `WORDLIGHT_API_BIBLE_KEY` environment variable, which then takes precedence. It is never sent to the studio page, browser storage, shows or exports. **Disconnect NKJV** removes a saved key.
- Chapters are fetched whole and kept in the companion's memory for at most an hour and at most 499 verses in total (until API.Bible's caching terms are clarified); nothing is cached in the browser or on disk. A chapter that arrives incomplete is refused rather than shown partly.
- Slides carry the copyright line API.Bible returns, and the show records the provider, Bible id and fetch time. Fair-use reports (FUMS) are sent with an anonymous device id and a session id, without a user id.
- The web version looks up NKJV through the paired companion's file or key when there is one, otherwise from bolls.life directly. The key itself never leaves this computer.
- **Import NKJV file** installs NKJV from your own Bible file (FreeShow .fsb, a VPL text file, or a ZIP with one) so NKJV works offline. Import only a file you are licensed to use; it stays in the data folder, is never shared, and Wordlight never downloads NKJV for you. An imported copy is used before API.Bible and bolls.life.
- Without either, **Use pasted NKJV text instead** still loads your own pasted NKJV text with the publisher notice.

Whether NKJV is available depends on your API.Bible account and plan. Official documentation: [authentication](https://docs.api.bible/quick-start/authentication/), [Bibles](https://docs.api.bible/guides/bibles/), [chapters](https://docs.api.bible/guides/chapters/), [passages](https://docs.api.bible/guides/passages/), [content formats](https://docs.api.bible/resources/content-output-formats/), [fair use](https://docs.api.bible/resources/fair-use/), [referencing verses](https://docs.api.bible/resources/referencing-verses/), and the [terms](https://api.bible/terms-and-conditions).

## Performance notes
The studio rebuilds the slide list only when the content behind it changes, so typing an explanation or switching tabs on a long passage stays responsive. The preview, thumbnails and output skip redrawing when nothing visible changed, and the timer updates the screen once a second rather than restyling it four times a second. Browser saves no longer re-check the save they just wrote; data written by another tab is still validated before it becomes the backup. `performance.test.mjs` covers these shortcuts. Fitting text to the slide always starts again from the design sizes, so a font that arrives late can make text larger again as well as smaller (`dist/fit.mjs`, covered in `slide-breaks.test.mjs`).

## Scenes and selecting slides
Each show has scenes, like scenes in OBS. A scene holds its own passage or range, text slides, styles, chosen words and preview position. Use the scene bar above the slides to switch scenes, rename the current scene, create a **New scene**, or **Save as new scene** to keep the current scene and continue in a copy. For example, keep Luke 10:18-20 in one scene, look up John 3:16-18 in the next, and come back later. **Remove scene** can be undone from the same bar. A show keeps at least one scene and holds up to 30. The show title belongs to the show; each scene has its own name.

Switching scenes changes the preview only. The screen keeps the last slide you sent, and the scene list marks the scene that is on screen. Shows saved before scenes existed open as one scene, Scene 1, with nothing changed. Saves, Export library, Import, Duplicate show and the local companion keep every scene.

Click **Select slides** above the thumbnails, or Ctrl/Shift/Cmd-click a thumbnail, to select slides in the deck. Each slide is selected on its own: one verse, one blank-line section of pasted text, or one continuation page. The bar that appears can select all, clear, move earlier or later, duplicate, delete (with undo), and copy or move the selection to another scene or show. Copies become editable text slides, one per selected slide, in the order shown, so deleted pages stay deleted. Moving can be undone with Undo deletion, which also restores the destination. Editing a passage, slide body or explanation re-splits it into pages, so page-level deletions and positions for that text are cleared. **Organize slides** works with whole items (a passage, a text slide with its continuation pages, a word study).

## Live view in the studio
Beside the editable **Preview** (below it on narrower windows) the studio shows **Live**: a copy of the last slide Wordlight sent, with its show and scene, styling, highlights, credit, timer and hidden state. Editing, switching scenes and switching shows never change it; only Send to screen, double-click, the live arrows and Hide/Show screen do. It mirrors what Wordlight sends to its outputs. It cannot confirm what a TV or OBS actually displays. Choose **Full screen** or **Lower third** above it to see either output.

With OBS scene sync on (Settings), the live copy also has your OBS scenes: the scene OBS is on, every camera, and the last two scenes you picked. **All scenes** opens the full list beside the live copy, with no sideways scrolling; press it again, press Escape or click elsewhere to put it away. The headings are your own: a scene in OBS named like `──── CAMERAS ────` (two or more dashes) becomes the heading for the scenes below it. Without such dividers, scenes that start with the same words, such as `Section · Hymn` and `Section · The Word`, are grouped.

## Lower third over video
The lower third shows the live slide in a band on a transparent 1920 × 1080 page, for placing over a camera or video in OBS. It follows the same live state as the full-screen output, so one Send (or live arrow) updates both. Hide screen makes the lower third fully transparent. The timer appears in its corner when shown.

The band's text rewraps to the band's own width: line breaks made for the full screen (poetry and pasted lines) become spaces, so a short wide band is used fully; song lyrics keep their lines. The band shows the heading, subheading, slide text, a word study's verse and explanation, the reference and version, and the scripture credit; the small heading and page numbers are left out. Bold and italic follow the slide.

**Stream lower third** (under LIVE in the studio, and at the top of the phone remote) turns the band on or off without changing the slide or the projector. With the lower third placed inside each camera scene in OBS, this one switch replaces a second set of camera scenes. It stays as you left it between slides and restarts. Another program on the same computer can set it with `POST /api/lower-third` and `{"visible":true}`.

Open **Lower 3rd setup** in the Live pane to set the largest band height (the band fits its text, up to that height) and the band width, distance from the bottom, alignment and side margin, background color and opacity, text color, text size, Fit text to the band, and whether to show the reference. Click **Apply lower third settings**; the settings are kept with the live screen across Send, live arrows, scene and show changes and refresh, and do not change the full-screen output. The band always stays inside the canvas. With Fit on, text uses the largest size up to Text size that fits the band; text that still does not fit makes the band grow upward instead of being cut off.

OBS setup, with the local companion running:
1. Add a Browser source above your video source. Leave Local file off.
2. URL: http://127.0.0.1:18765/?view=lower&obs=1, width 1920, height 1080.
3. Keep the full-screen Browser source (`?view=output&obs=1`) for the projector if you use one.
Use the local companion for this. OBS cannot sign in to the private web version, and Window Capture does not keep transparency. **Open lower third window** opens the same page in a browser window for checking.

## Songs
**Songs** (local studio, or a paired web studio) searches your song library by any lyric line, and the FreeShow library on this computer by title and category. Wordlight reads FreeShow's index and opens a song's file only when you open the song; it never writes FreeShow files. Open a song to see its arrangement, then **Add to show**: the song is copied into the show (sections, the chosen arrangement, author, copyright and CCLI number as stored), so the show runs offline and is not changed if the library changes. Song slides follow the show's Design, are fitted to the screen and carry the song credit. The section bar under Live jumps to any section of the song on screen.

**New song**, **Edit**, **Export** and **Import song file** work without FreeShow. Lyrics are plain text: a `[Verse 1]` line starts a section, a blank line starts a new slide, and a slide with only `(blank)` is a blank cue. The arrangement is the section labels in order, comma separated, with repeats allowed. **Save** in the editor updates the song library and the show; **Only for this show** leaves the library as it is. **Import song file** reads Wordlight song files, FreeShow `.show` files, and the formats other programs use: CCLI SongSelect (the `.usr` file and the lyrics `.txt` download), OpenLyrics `.xml` (exported by OpenLP and others), ChordPro (`.cho`, `.chordpro`, `.chopro`, `.pro`, chords removed) and plain text (headings such as Verse 1 or Chorus, or `[Verse 1]` lines, name sections; the file name is the title). From **ProPresenter 6** (and 5), choose the `.pro6` files: groups such as Verse 1 and Chorus become sections and a saved arrangement gives the order. From **EasyWorship 6 or 7**, close EasyWorship (so its latest songs are written into the files), then choose its two song databases together, `Songs.db` and `SongWords.db` (in EasyWorship's `Databases\Data` folder, for example `C:\Users\Public\Documents\Softouch\EasyWorship\Default\v6.1\Databases\Data`): every song goes into the library with its sections, author, copyright and CCLI number. Binary files, such as ProPresenter 7's `.pro`, are refused with a reason (ProPresenter 7 songs need exporting as text, or as .pro6 from ProPresenter 6); UTF-16 and older Windows text files are read correctly. Title, author, copyright and CCLI number come along where the file has them. Choose one file to add it to this show as its own item; choose several (up to 3,000) to add them to the song library at once, which is how a church brings the songs it already has. Songs already in the library (same title and first line) are skipped, and the message says how many were added, skipped or could not be read. Lyrics pasted with no labels become one verse, split at blank lines. If you leave the arrangement as it was, new sections join the end. A label used twice with the same words is a repeat, and with other words it gets the next number. A lyric line that looks like a label, such as `[x2]`, is shown with a backslash so it stays a lyric. If the library cannot be written, **Only for this show** keeps a new song in the show.

Limits (refused with the exact numbers, never cut): 60 songs per show; per song 200 sections, 60 slides per section, 20 arrangements of up to 400 entries, 200,000 characters of lyrics, and each arrangement expanding to at most 1,000 slides and 300,000 characters; per show the chosen arrangements expand to at most 3,000 slides and 2,000,000 characters. Titles up to 300 characters, details such as copyright up to 2,000.

### Song library
The local studio also keeps its own song library in `.wordlight-data/songs/`: one file per song (ids start with `wl-`) and an `index.json` with titles and authors only. Search covers the library and FreeShow together; the source list narrows it to **My library** or **FreeShow**, and library songs carry a **Library** tag. Without FreeShow the library still works and the status line says FreeShow was not found.

In the song editor, **Save** updates the song library and the show together: a FreeShow or new song becomes a new library song, and a library song is updated. **Only for this show** changes the show's copy only, for a one-off change such as leaving out a verse. If the library copy changed since it was opened (another tab, an import), the save is refused and **Save as new song** keeps both. Shows always hold their own copy, so changing or removing a library song never changes a saved show.

**Remove from library** moves the song file to `songs/removed/`. **Export library** downloads every library song as one file (up to 50 MB, the size an import accepts). **Import library** adds the songs from such a file and keeps their library ids, so importing the same file again, or a song repeated within it, is skipped. Songs that fail checks are counted and named; an import that would pass the 6,000-song limit is refused whole. A damaged `index.json` is kept as `index.json.damaged` and reported; nothing is written until it is fixed. If the index cannot be written, a save, import or remove is undone and reported. A missing or unreadable FreeShow library never stops the song library, and **My library** does not read FreeShow at all.

Not yet: FreeShow media and styling (listed when a song opens), lyric search of FreeShow songs that aren't in the library, and CCLI services.

### Finding the song being sung
Type any line you hear. Tone marks, case, apostrophes, punctuation and word spacing don't matter, and a typo is forgiven when nothing matches exactly. Each result shows the artist and the line that matched. One rule covers everything: **one click or Enter looks, double-click or Shift+Enter goes to the screen**. Looking at a song puts it in a temporary item that the next look replaces while you stay on that item. Sending it, **Ctrl+Enter** or **+** makes it a normal item. Songs that go on screen rank higher next time (counts in `songs/usage.json`).

**Quick capture** is for a song that isn't in the library. Enter sends the typed line to the screen, Shift+Enter adds a line to the same slide, and a number key in the empty box brings that line back. The song is saved to the library as a draft as you go. **Drafts to check**, in the source list, shows them; set the status to Checked in the song editor once someone fluent has read the words. **Setlist** takes pasted first lines, one per song, finds each one and adds them as separate items.

Hold a tab count of one: if a second studio tab saves first, the other tab loads those changes and says its last change was not kept. Next, Previous and clicker keys never bring back a hidden screen; press B or Show screen. Songs marked **Check first** are held for search only: read the words before sending them. Send and double-click stop at the preview for these songs; Shift+Enter then sends what you have read.

### Settings
**Settings** in the studio, or **Song settings** under More on the phone, are kept in `.wordlight-data/settings.json` and shared by both. **Songs on screen** (the saved words never change): lines per slide, hiding repeat marks like (2x), all capitals, and the song name at the bottom. **Screens:** the projector and OBS outputs fade from one slide to the next in 0.4 seconds, as presentation apps do (on by default; turn it off for a hard cut); the studio's preview and live view always change at once. The **second version** under each verse, chosen in the Bible panel or on the phone, is kept here too. Also what one click on a search result and one tap on the phone do, whether Check first songs stop at the preview, and which sources song search covers. The same screen lists the keys; press **?** to open it.

### Building the songbook
`tools/build-songbook.mjs` makes the library file for **Import library** from the FreeShow library and the July catalogue, keeping hand-typed shows, named hymn books and chorus collections, plus a reserve of core Nigerian worship songs. Hymns that appear in two books are kept once. It reads those sources and writes one file; lyrics never go into this repository. The library holds up to 6,000 songs. Line search loads when Wordlight starts, from one cache file (`song-search-cache.json`), which is rewritten soon after the library changes.

## Standby screens
The list beside **Hide screen** says what shows while the slides are hidden: black, or a standby screen set up in **Settings** (a picture, an OBS scene, or both). With OBS connected, every other OBS scene is at the bottom of the list, so one can be used without setting it up first; the projector goes dark for a scene that has no picture. **Keep “…” in this list** then adds it for next time, on the phone too.

## Graphics output
`http://127.0.0.1:18765/?view=graphics&obs=1` is a transparent 1920 × 1080 page for an OBS Browser source above cameras and video. An OBS without a browser, such as the church's, shows the same graphics through the `graphics` channel of the Wordlight source. The graphics are their own layer, apart from the slides: they need no slide on screen, and the projector shows only those ticked for it. **Graphics** in the studio sets them up:
- **Logo**: an image you upload, with its position, size and opacity.
- **Timer**: the same timer as the slides (start, pause and reset in Timer), with its own position, size and an option to hide at 0:00. Turn the slide timer overlay off if both would be visible in OBS.
- **Background**: a holding colour or image that covers everything under it. It is off until you press Show.
- **Title card**: a title and a subtitle or speaker name.

**Where each one shows.** Every graphic has two ticks, **Projector** and **OBS**; a new one is for OBS only. On the projector and the Present window it lies over the slide or the standby picture, and a screen that was made black stays black. **Where each one sits** is one of seven positions with its own distance from the side and from the top or bottom, or drag it in the preview: the boxes fill themselves in, measured from the nearest edges. The position and the ticks are also on each saved graphic, and changing them moves it at once while it is on.

**Saved graphics.** Set a graphic up once, give it a name and press **Save to the list** (up to 24). The list at the top of Graphics then switches each one on or off with one press. The same buttons are in **Timer**, in Quick jump (type its name) and on the phone. A saved title or name has its words beside the button, so they can be typed before it goes on. There is one logo, timer, background, title card and name at a time: switching on a second title replaces the first, and only the part that changed fades. A saved countdown uses Wordlight's one clock: it starts from its own number of minutes when it is switched on, but if the clock is already counting, or is paused on the livestream, it is left alone, so a countdown can be edited or moved from the centre to a corner without restarting.

**Title card** and **Name** (a name and a role) can each have a box behind the words or plain words, with their own colour, size and distance from the edges.

Settings are edited in the dialog's preview. **Apply settings** sends them (elements already on air update); each **Show** or **Hide** changes only that element. Graphics are not hidden when slides are blanked, and they are not stored in shows.

Images are PNG, JPEG or WebP (SVG is not accepted). Logos are reduced to 512 px wide and backgrounds to 1920 × 1080 before upload. The companion stores up to 200 images (3 MB each) once each, in `.wordlight-data/assets`, and serves them to OBS. **Remove unused from image library** takes the images that neither the graphics nor any show in the local studio use out of the image library; an image on air or in a saved show cannot be removed. Removed images leave the lists, but their files are kept and still served, so a show saved only in a web studio keeps its background; uploading the same image again brings it back. Save show and Export library include each background image the shows use, once; if one cannot be included, nothing is exported. Import stores those images before adding the shows; if an image is damaged, missing or cannot be stored, nothing is imported, and a file without images imports anywhere. Graphics images are not in exports, so to move graphics copy `.wordlight-data/assets` with the session. The web version has no graphics, and a screen sent from the web studio keeps the companion's graphics.

Full screen and lower third keep their own timer overlay and never show the logo, so use either the slide timer overlay or the graphics timer for a given OBS composition.

## Saving to the companion
Edits are kept in the browser first and then saved to the companion. If the companion is unreachable the status says "Not saved to this computer yet", and the save is retried when the connection returns. On reconnect, the newer of the browser and companion copies wins (the same rule as at startup). If the studio opens before the companion is ready, it retries the connection with a growing delay.

