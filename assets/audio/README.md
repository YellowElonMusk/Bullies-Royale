# Menu music — drop your track here

The main menu plays **one looping music track** from this folder. Name it exactly:

```
assets/audio/menu_theme.mp3     (tried first  — plays everywhere, recommended)
assets/audio/menu_theme.m4a     (tried second — AAC; great on iPhone/Safari)
assets/audio/menu_theme.ogg     (tried third  — Ogg Vorbis; skipped automatically on browsers that cannot play it)
```

Only one is needed. If several exist, the first one in the list above wins.

**Then edit `assets/audio/manifest.json`** so the game knows the track exists without probing for it:

```
{ "menu": "menu_theme.mp3" }      (the file name in this folder)
{ "menu": null }                  (no track yet: the procedural ambience plays, nothing else is fetched)
```

With a manifest the game never probes for missing files, so a build without music logs no 404s. Delete the
manifest to fall back to probing the three names above.

## What happens

- iPhones (and most browsers) do not allow sound before the player touches the screen, so the music starts on the
  **first tap** ("TAP TO ENTER THE RING", SKIP, or any button) and fades in over ~2.5 s.
- It loops forever, is routed through Web Audio (volume slider, mute, a short duck under the FIGHT! impact), fades out
  and pauses when the page is hidden (app switch, lock screen) and resumes when it comes back.
- Music / SFX volume and mute are saved on the device (Settings panel).
- **No track?** The menu plays a quiet procedural "infernal ambience" instead (low drone, filtered wind, distant
  crackle), so it is never silent. Settings shows which one is playing.

## Recommendations

- 128-192 kbps MP3 or AAC, 44.1 or 48 kHz stereo. Keep it under ~6 MB: it streams, but smaller files start sooner on
  mobile data.
- Master it so it **loops cleanly** (end on the downbeat, no fade-out). An `<audio loop>` stream can leave a few
  milliseconds of gap at the loop point on some browsers; a track that starts and ends on a hit hides it.
- Leave ~1 dB of headroom: the UI sound effects play on top of it (there is a gentle bus compressor).
- iPhone's silent switch mutes web audio. That is expected behaviour, not a bug.

## Notes for developers

- Lookup happens once per browser tab after the first tap (`HEAD`, falling back to a 1-byte `GET`); the result is
  cached in `sessionStorage` (`br.audio.track`). After adding a file, open the game in a new tab (or clear that key).
- `manifest.json` is read first (one small fetch). Only without a manifest does the game probe the three names, and
  then a missing file shows up as up to three 404 lines in the browser console — harmless.
- Opening `index.html` straight from disk (`file://`) cannot fetch the track; serve the folder over HTTP.
- Make sure you have the rights to the track you ship (and credit it in the project README).
- Code: `src/ui/audio.js`.
