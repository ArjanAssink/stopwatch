# Voice Stopwatch

A good-looking browser stopwatch you can control with your voice.

**Live:** https://arjanassink.github.io/stopwatch/

## Voice commands

Click **Enable voice**, allow microphone access, then just say:

| Say | Does |
| --- | --- |
| `go`, `start`, `resume`, `continue` | Start / resume |
| `stop`, `pause`, `hold`, `wait` | Pause |
| `lap`, `split`, `mark`, `next` | Record a lap |
| `reset`, `clear` | Reset to zero |
| `restart` | Reset and start again |

Commands fire on interim speech results, so the delay between speaking and the stopwatch reacting is kept as short as the browser allows. A short tone confirms each command.

## Keyboard

`Space` lap (starts the watch if it is stopped) · `Enter` or `S` start/stop · `L` lap · `R` reset · `M` toggle microphone

## Browser support

Voice control uses the Web Speech API: Chrome, Edge and Safari. Firefox has no speech recognition, so it gets buttons and keyboard only. Chrome sends audio to Google's speech service, so it needs a network connection.

## Development

Plain HTML, CSS and JavaScript, no build step. Open `index.html` or serve the folder:

```bash
python3 -m http.server 8000
```

Every push to `main` deploys to GitHub Pages via `.github/workflows/pages.yml`.
