# FlightDeck

An interactive 3D portfolio. You start in a Cessna 172 above the clouds at dusk, pick a project on the GPS, and jump to a world built around it.

**Status:** first version. The cockpit and the aircraft damage hangar are built. The MAVIS and Sycophancy Eval worlds are planned; for now those destinations show a project briefing.

## Run it

There is nothing to install or build. From this folder:

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173. An internet connection is needed, because Three.js and the fonts load from the web.

## Edit it

- `js/content.js`: all the text, including the job summary (currently a placeholder)
- `js/cockpit.js`, `js/instruments.js`: the flight deck, gauges and GPS
- `js/sky.js`: the dusk sky and space backgrounds
- `js/hangar.js`: the aircraft damage world
- `js/main.js`: camera, input, flight motion and jumps
- `js/ui.js`, `css/style.css`: buttons, panels and the Quick view page

Quick view shows the same content as a plain page. It opens by itself when 3D is not available.
