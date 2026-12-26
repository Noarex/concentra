# concentra

A scheduled focus mode for Linux (Arch) and macOS. During the hours you set, it blocks distracting sites, apps and YouTube. The blocks don't lift until the time is up, and they come back after a restart.

Concentra isn't impossible to get around: anyone with sudo can remove it at any time.

The command is `concentra`. `odak` and `focus` are aliases for it.

## What it blocks

- **Sites:** through browser policy (Brave, Chromium, Chrome, Firefox) and `/etc/hosts`.
- **YouTube:** the subscriptions feed, plus a **channel allowlist**. During focus, only videos from the channels you allow play, and Shorts are off. This is done by an extension that policy force-installs in the browser and that can't be turned off (Chromium-based browsers).
- **Apps:** apps such as Discord are closed during focus.
- **Network:** optionally, Tailscale traffic or specific IP addresses (`nftables`).
- The browser is closed each time blocking starts. Tabs that were left open land on the block page when they reopen.

## Commands

| Command | What it does |
|---|---|
| `concentra 2` / `concentra 1.5` / `concentra 45m` | One-off focus (24 hours at most) |
| `concentra week` | Automatic focus Monday to Friday (07:30-20:00 by default) |
| `concentra full` | Automatic focus every day |
| `concentra day` / `concentra day tomorrow` | A program for a single day, 07:30-20:00. Starts right away inside those hours; if they're over, it's set for tomorrow |
| `concentra full 3d` / `concentra week tomorrow` | Starts the plan on a later date (30 days at most). Only when there is no plan; while it waits, `concentra full` starts it right away |
| `concentra plan off` | Turns the plan off after the waiting time (3 days by default) |
| `concentra plan pause <days>` | Pauses the plan for <days> days after the waiting time, then the plan resumes by itself |
| `concentra plan undo` | Withdraws the pending request |
| `concentra plan resume` | Ends the pause now |
| `concentra break` | A 15 min break. Its length is added to the end time |
| `concentra channel` | YouTube allowlist |
| `concentra channel add\|remove @channel` | Changes the list (only outside focus) |
| `concentra extension` | Setup steps and status of the YouTube extension (macOS) |
| `concentra status` | Current status |
| `concentra uninstall` | Removes concentra completely: blocks, settings (backed up first) and the package. Doesn't work while a focus or plan is on |
| `concentra help` | List of commands |

Tightening the plan (week → full, `undo`, `resume`) applies at once. Loosening it (off, pause, full → week) takes the waiting time.

## Settings

`/etc/concentra.conf`: plan hours, break length, waiting time, blocked sites and apps, network blocks. You can also put your own additions in `/etc/concentra.d/*.conf`. Example:

```bash
# /etc/concentra.d/mine.conf
BLOCK_TAILSCALE=yes
APPS+=(moonlight)
```

The state is kept in `/var/lib/concentra`.

## Install

**Arch Linux:**
```
git clone https://github.com/Noarex/concentra.git && cd concentra/aur && makepkg -si
```

**macOS (Homebrew):**
```
brew tap noarex/concentra https://github.com/Noarex/concentra
brew trust noarex/concentra
brew install concentra
sudo concentra --setup
```
On macOS, sites are blocked through `/etc/hosts`, the network through `pf`, and the 30-second check runs on launchd.

`sudo concentra --setup` asks for two things, each only once:
- **Brave settings profile:** turns off private windows, Tor windows and guest mode. On macOS a profile is fixed, so these stay off all the time, outside focus too (on Linux they are only off during focus). Approve it in System Settings → General → Device Management.
- **YouTube extension:** on Macs that aren't managed by MDM, macOS doesn't allow force-installing an extension from outside the Web Store. So it is loaded into Brave by hand with "Load unpacked" (`concentra extension` shows the steps). During focus, Brave is closed if the extension isn't loaded and enabled in every Brave profile.

Update: `brew update && brew upgrade concentra` (macOS), `git pull` followed by `makepkg -si` (Arch).

## Coming from 1.x

Up to 1.7, the command was `odak` and everything was in Turkish. After updating:
- `odak` still works, and so do the old commands (`odak hafta`, `odak mola`, `odak 45dk`, ...).
- Old setting names (`SITELER`, `UYGULAMALAR`, ...) still work in your `.conf` files.
- A running focus, plan, break or pending request carries on where it was.
- On macOS, run `sudo concentra --setup` once and press the reload button of the extension in `brave://extensions` (or restart Brave).
