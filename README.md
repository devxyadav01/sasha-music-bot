# ✦ Sasha — High-Precision Discord Music Bot

**Sasha** is a sleek, minimalist Discord music bot built around the **Nocturne Rose / Velvet Obsidian** design system—soft lavender accents, clean Unicode typography, zero funky emoji clutter, and a matching glassmorphic real-time web dashboard.

---

## Features

- **Audio Engine (Lavalink v4 + Shoukaku v4):** 48 kHz Opus audio, automatic multi-node failover, session resuming, Stage channel auto-speaker, and smart cross-source fallback resolution (ISRC + title/artist matching).
- **Multi-Source Support:** YouTube, YouTube Music, Spotify, Apple Music, Deezer, Tidal, SoundCloud, Bandcamp, direct HTTP streams, and live radio (via LavaSrc).
- **SponsorBlock Integration:** Automatically skips sponsors, self-promos, and non-music intros/outros.
- **Persistent Now Playing Controller:** Live-updating embed with clean progress bar, aesthetic controls (`‹‹`, `▸/‖`, `››`, Loop, Mix, Vol−/+, Save, Lyrics, Queue, Autoplay, Stop), and a live DSP preset dropdown.
- **Dedicated Song-Request Channel:** Run `/setup request-channel` to create `#sasha-requests`—drop any song name or link with zero slash commands needed.
- **Power-User Queue Tools:** `move`, `swap`, `remove`, `dedupe`, `shuffle`, `skipto`, `clear`, `history`, `fairqueue` (round-robin anti-hogging), `savequeue`, and `loadqueue`.
- **Real-Time Audio DSP:** 15 presets (Bass Boost, Deep Sub, Nightcore, Vaporwave, Slowed + Warm, 8D Spatial, Karaoke, Lo-Fi Room, Velvet Soft, Air & Clarity, Pop, Electronic, Rock, Normalize), plus live `speed`, `pitch`, and 3-band custom `eq`.
- **Live Synced Lyrics:** Powered by LRCLIB (no API key required) with real-time line highlighting in both Discord and the Web Dashboard.
- **Library & Analytics:** Cross-server Liked Songs, personal playlists (create, add, remove, play, export JSON, import URL), server stats, leaderboards, and 30-Day Wrapped.
- **Moderation & Polish:** DJ role, vote-skip/vote-stop thresholds, 24/7 mode, idle auto-leave, explicit track filtering, keyword blacklist, configurable limits, localization (`en`, `hi`, `es`), message context menu (**Apps → Play with Sasha**), and optional prefix commands (`s!`).
- **Companion Web Dashboard:** Real-time WebSocket studio controller with drag-and-drop queue reordering, click-to-seek progress bar, synced lyrics, DSP deck, insights, and live settings.
- **Zero-Native Database:** Pure WASM SQLite (`sql.js`) stored in `data/sasha.db`—no C++ build tools needed on Windows.

---

## Folder Structure

```
d:\Dev music bot
├── .env.example
├── package.json
├── tsconfig.json
├── lavalink/
│   └── application.yml          # Lavalink v4 + youtube-plugin + LavaSrc + SponsorBlock
├── scripts/
│   ├── download-lavalink.ps1    # Downloads Lavalink v4.3.0 JAR
│   ├── start-lavalink.ps1       # Starts the Lavalink audio node
│   └── start-sasha.ps1          # Installs, builds, and launches Sasha
└── src/
    ├── index.ts                 # Main entrypoint
    ├── shard.ts                 # Multi-shard launcher (for 2,500+ guilds)
    ├── deploy-commands.ts       # Registers slash + context menu commands
    ├── config.ts                # Environment configuration
    ├── theme.ts                 # Nocturne Rose design tokens & glyphs
    ├── client/SashaClient.ts
    ├── audio/                   # GuildPlayer, PlayerManager, Resolver, Filters
    ├── database/Database.ts     # Pure WASM SQLite persistence
    ├── services/                # Synced Lyrics (LRCLIB), Request Channel
    ├── commands/                # Playback, Queue, Audio, Library, Utility, Context, Prefix
    ├── events/registerEvents.ts
    ├── ui/                      # Aesthetic Embeds & persistent Controllers
    ├── i18n/                    # English, Hindi/Hinglish, Spanish
    ├── utils/                   # Logger, formatting, cooldowns, guards
    └── web/                     # Express + WebSocket Dashboard & public UI
```

---

## Cloud / Bot Hosting via GitHub

Sasha is ready to deploy straight from GitHub on **Railway**, **Render**, **Koyeb**, **Pterodactyl / Discord bot panels**, or any **Docker** host.

### Option A — Bot Hosting Panel (Pterodactyl, Discloud, etc.)
1. Connect your GitHub repository in the panel.
2. Set **Build / Install command:** `npm install && npm run build`
3. Set **Start command:** `npm start` (or `npm run start:prod`)
4. Add environment variables in the panel (never commit `.env`!):
   - `DISCORD_TOKEN`
   - `DISCORD_CLIENT_ID`
   - `AUTO_DEPLOY_COMMANDS=true` *(auto-registers all slash commands on startup!)*
   - `LAVALINK_NODES=[{"name":"main","url":"your-lavalink-host:2333","auth":"your-password","secure":false}]`
   - `DASHBOARD_HOST=0.0.0.0`
   - `DASHBOARD_TOKEN=pick-a-strong-secret` *(recommended if dashboard is public)*
   *(Panels that inject `PORT` or `SERVER_PORT` are detected automatically.)*

### Option B — Railway / Docker (Bot + Lavalink Together)
- Deploy **Lavalink** using `lavalink/Dockerfile` (exposes port `2333`).
- Deploy **Sasha** using the root `Dockerfile` (configured in `railway.json`).
- Or run both on a VPS with one command:
  ```bash
  cp .env.example .env   # fill DISCORD_TOKEN and DISCORD_CLIENT_ID
  docker compose up -d --build
  ```

---

## Windows Setup Guide

### Already Installed on Your System
- **Java (OpenJDK Temurin 25)** — ready for Lavalink v4
- **FFmpeg 9.0.2** — ready
- **Git** — ready

### Step 1 — Install Node.js LTS
Open PowerShell and run:
```powershell
winget install OpenJS.NodeJS.LTS
```
Close and reopen PowerShell so `node` and `npm` are on your `PATH`, then verify:
```powershell
node -v
npm -v
```

### Step 2 — Create Your Discord Bot Application
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application** → name it **Sasha**.
2. Open the **Bot** tab:
   - Click **Reset Token** and copy the token (keep it private).
   - Under **Privileged Gateway Intents**, enable **Message Content Intent** (required for `#sasha-requests` and optional `s!` prefix commands).
3. Open **OAuth2 → General** and copy your **Application ID** (`DISCORD_CLIENT_ID`).
4. Open **OAuth2 → URL Generator**:
   - **Scopes:** `bot`, `applications.commands`
   - **Bot Permissions:** `View Channels`, `Send Messages`, `Embed Links`, `Read Message History`, `Manage Messages`, `Connect`, `Speak`, `Use Voice Activity`, `Manage Channels` (optional, for auto-creating `#sasha-requests`), `Mute Members` / `Request to Speak` (optional, for Stage channels).
   - Open the generated URL to invite **Sasha** to your server.

### Step 3 — Configure `.env`
In `d:\Dev music bot`, copy `.env.example` to `.env` and fill in your values:
```powershell
Copy-Item .env.example .env
notepad .env
```
Minimum required fields:
```env
DISCORD_TOKEN=your_bot_token
DISCORD_CLIENT_ID=your_application_id
DISCORD_DEV_GUILD_ID=your_test_server_id   # optional, makes slash commands appear instantly
```

> **Optional — Spotify Playlists:** To load full Spotify playlists/albums, add your Spotify Client ID & Secret inside `lavalink/application.yml` under `plugins.lavasrc.spotify`.
> **Optional — Dashboard Security:** If you expose port `3000` outside localhost, set `DASHBOARD_TOKEN` in `.env` and open `http://your-host:3000/?token=YOUR_TOKEN`.

### Step 4 — Install Dependencies, Build & Register Commands
```powershell
cd "d:\Dev music bot"
npm install
npm run build
npm run deploy-commands
```

### Step 5 — Start Lavalink & Sasha (2 Terminals or Double-Click)

Double-click the `.cmd` launchers in `d:\Dev music bot` (no PowerShell execution-policy issues!):
1. **`start-lavalink.cmd`** — starts Lavalink v4 audio engine (wait until `Lavalink is ready to accept connections.`).
2. **`start-sasha.cmd`** — launches Sasha & the Web Dashboard at `http://localhost:3000`.
3. *(First time only, after filling `.env`)* **`deploy-commands.cmd`** — registers all 44 slash commands + `Play with Sasha` context menu.

Or from PowerShell:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-lavalink.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start-sasha.ps1
```

### Step 6 — Open the Web Dashboard & Test in Discord
- Visit **`http://localhost:3000`** in your browser for Sasha's live Studio Controller.
- In Discord, join a voice channel and run:
  - `/play <song name or link>`
  - `/setup request-channel` to create `#sasha-requests`
  - `/help` to explore every command interactively

---

## Useful Commands
| Script | Description |
| :--- | :--- |
| `npm run dev` | Run directly with live TypeScript reload (`tsx`) |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm run typecheck` | Check types without emitting JS |
| `npm run deploy-commands` | Register slash & context menu commands |
| `npm start` | Start compiled bot |
| `npm run start:sharded` | Launch with Discord `ShardingManager` (large scale) |
