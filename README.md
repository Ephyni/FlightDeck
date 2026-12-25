# FlightDeck

**[Fly it now: ephyni.github.io/FlightDeck](https://ephyni.github.io/FlightDeck/)**

An interactive portfolio flown from a Cessna 172 cockpit. The views outside are photos I took during flight training. You start above the city at sunset, pick a project on the tablet, and fly through cloud to a place that tells its story.

**Start-up:** the cockpit begins dark. MASTER lights the gauges and AVIONICS wakes the radios and the tablet. Then drag, or use the arrow keys, to fly: the gauges follow the flight. Skip start-up and direct links such as `#storm` go straight past it.

**Destinations**

- **Sycophancy Eval:** a thunderstorm. Guess whether an AI will hold its ground when someone pushes back, and the plane does what the model really did. Four rounds, all quoted from saved replies.
- **MAVIS:** the city at night. Its lights ripple with a voice, and one beacon stays on when an action has been checked.
- **Aircraft damage:** land on the runway and taxi into the training hangar, where the power fails. Aim a flashlight at a real test photo and decide whether it shows a dent or a crack.

**Status:** live. GitHub Pages publishes the `main` branch.

**Photos:** the flight and hangar photos are my own, with tail numbers and location data removed from the published copies. The cockpit is a 3D model rendered by `tools/cockpit.swift`. The storm, night, rain, screens, needles and hangar exterior are added in code. `img/crack.jpg` is a cropped image from the [Roboflow Aircraft Dataset](https://universe.roboflow.com/youssef-donia-fhktl/aircraft-damage-detection-1j9qk), listed as CC BY 4.0.

## Run it

There is nothing to install or build. From this folder:

```bash
python3 dev.py
```

Then open http://localhost:5173. The page refreshes by itself whenever you save a file. An internet connection is needed, because the fonts load from the web.

## Edit it

- `dev.py`: the local preview server (not used by the published site)
- `js/content.js`: all the text, including the job summary, plus the `email` and `resume` settings that turn on those buttons
- `js/flight.js`: draws the cockpit, needles, weather, runway and hangar, and handles looking around
- `img/`: the photos
- `js/rounds.js`: the short activity at each destination
- `js/clouds.js`: the 3D storm and the clouds you fly through
- `js/sound.js`: makes the engine, wind, rain, thunder and landing sounds in code (no audio files)
- `js/panel.js`: where the cockpit's screens and buttons sit, and what the screens show
- `tools/cockpit.metal`, `tools/cockpit.swift`: the cockpit's 3D model and the renderer that makes `img/panel-*` and, for landing, the view from the pilot's seat in `img/seat-*` (macOS only)
- `tools/sky.swift`: clears up the sky in `img/city.jpg` and `img/clouds.jpg` from the original flight photos (macOS only)
- `js/ui.js`, `css/style.css`: buttons, panels and the Quick view page

Quick view shows the same content as a plain page. It opens by itself when the cockpit view cannot start.
