# Saved Places (installable web app)

Keep track of places on a map. Runs on Linux and Windows today (phones later), as a normal
web page that you can install as an app. No accounts, no API keys, no pip installs.

## Run
    python serve.py          # Windows: py serve.py
It opens http://localhost:8765/ in your browser. In Chrome or Edge, click "Install app" in the
toolbar (or the install icon in the address bar) to get it in its own window with an icon.
Always use the same address: your places are stored in the browser for localhost:8765.

## Using it
- Search above the list, then pick a result to save it. Or right-click the map (two-finger tap
  on a touchpad) to drop a pin. Drag the pin to adjust before saving.
- Folders: "New folder" creates one; choose it in the Folder box when saving a place, or use "Move to..." on a list
  row. Folders show as collapsible groups; Rename / Delete are on each folder header (deleting keeps the places).
  The folder dropdown shows one folder on the list and on the map.
- Tags: create each tag once in "Manage tags" (or with "+ New tag" in the place form), then assign it by
  clicking: every tag is a chip in the add/edit form, and each list row has a "Tag..." menu. Nothing to retype,
  so no typos. Renaming or deleting a tag updates every place. The tag filter lets you tick several tags and match
  places with ALL of them (Italian and Homemade) or ANY of them; clicking a tag on a list row adds it to the filter.
- Each folder has a color, shared by its pins on the map and the dot on its header. Hover a folder header and
  use "Color" to change it. A check on a pin (and next to the name) means visited. Unfiled places get a gray pin.
- Location: the target button on the map shows where you are (blue dot with accuracy circle) and keeps it
  updated; click it again to switch off. Your position is never saved. Desktop browsers estimate it from Wi-Fi
  or your network, so it can be off by hundreds of meters; phones with GPS are much more accurate.
- Directions: choose Directions on a place (popup or selected row) for a route from your location, drawn on the
  map with time, distance and turn-by-turn steps for walking, cycling or driving. Routes come from the public
  OpenStreetMap routing service (routing.openstreetmap.de, free for light use): your position and the place are
  sent to it. Public transport is not covered, so the panel links to Google Maps for that (opens a new tab).
- Search: type in the search box to filter your saved places (names, notes, folders, tags, addresses; ignores
  capitals and accents). Enter searches the map for an address instead. Press / to jump to the box.
- Sort (list header): added order, A to Z, or nearest first. Nearest turns your location on and shows each
  place's distance.
- Pick for me (list header): picks a random place from the ones in your list, optionally only unvisited, open
  now, or within a few km of you.
- Undo: deleting a place, folder or tag shows a message with Undo for a few seconds (no confirm box).
- Hours and contacts: places saved from search results or imports get opening hours, phone, website and address
  from OpenStreetMap when it has them. The popup shows Open now / Closed now. For other places use "Find hours
  and contact details" in the popup, or "Find hours and contacts..." in More to do all of them. You can also
  type them in the place form ("Contact and hours"). OpenStreetMap is volunteer-made, so many places have
  nothing; "open now" uses this device's clock and ignores public holidays.
- Many places: nearby pins merge into numbered circles (Leaflet.markercluster, loaded like Leaflet); only pins
  that changed are redrawn. Without the plugin the pins are drawn plainly.
- Google Maps: a "Google Maps" button next to Directions (popup, selected row, Pick for me) opens the place in
  Google Maps in a new tab for photos and reviews. Places imported from Google open their own Google page;
  others open a Google search for the name centered on the pin.
- Click a place to select it: its actions (Edit, Visited, Delete, Move to..., Tag...) appear under it.
- Less-used actions (New folder, Manage tags, Wheel zooms, Import, Export, Restore, Install app) are in "More".
- Click a pin or a list row for details (notes, directions, edit, visited, delete).
- Two-finger scroll moves the map, pinch zooms (Ctrl + scroll also zooms). Tick "Wheel zooms" if you use a mouse.
- Import... reads Google Takeout files (Saved lists as .csv, Saved Places.json, .kml, .geojson).
  Places are located from coordinates in the file if it has them. Otherwise each place is searched by
  name in the region its Google link points to (the link's own location is only rough, several km off).
  When a name matches several different places, nothing is guessed: you get a list of the candidates
  (address, distance from the link's location, a map link) and choose the right one or skip it.
  Places that could not be pinned down are tagged "check location".
- Export / Restore save everything to one file (places, folders with colors, empty folders, the tag library,
  settings) and merge it back in; nothing is overwritten. This is also how you move your data to another
  browser or to your phone. On phones "Share backup..." sends the file to Files, Drive, email or AirDrop.
  Files from older versions (just a list of places) still restore. A gentle reminder suggests a backup now
  and then, because the data lives only in this browser.

## Layout
    serve.py                 tiny local web server (Python standard library only)
    tools/vendor.py          downloads the map libraries into vendor/ (run once)
    tools/release.py         updates sw.js (file list and version) before you publish
    js/libs.js               loads the map libraries: vendor/ first, the CDN as a fallback
    index.html, style.css    page and styles (all colors/sizes are tokens at the top of style.css)
    fonts/                   DM Sans (SIL Open Font License, see fonts/OFL.txt)
    manifest.webmanifest     makes it installable; sw.js makes it work offline
    js/main.js               starts the app and loads the features listed in FEATURES
    js/core/                 BASE: map + search + saved list
      app.js                 map, search box, add/edit form, extension API (see top of file)
      search.js              place search (OpenStreetMap Nominatim, 1 request/second)
      store.js               places in localStorage
      dom.js                 small helper for building elements
    js/features/             ADD-ONS: each file is optional (remove its line in main.js)
      folders.js             folders: groups, new/rename/delete, move, filter
      tags.js                tags: library, click-to-assign chips, manager, filter
      popup.js               details popup
      find.js                filter saved places as you type
      sort.js                sort menu, nearest first
      pick.js                Pick for me
      details.js             opening hours, phone, website, address (core/hours.js, core/osm.js)
      location.js            "my location" button, blue dot (pauses in the background)
      sheet.js               bottom sheet on small screens
      add-here.js            round + button to add a place at the middle of the map
      directions.js          route panel: walk / bike / car, steps, Google Maps links
      check.js               "check location" tag for places whose position is a guess
      touchpad.js            two-finger pan, pinch zoom (tweak the constants at the top)
      google-parsers.js      CSV / JSON / KML readers
      google-import.js       Import... dialog and job
      backup.js              Export / Restore
      install.js             Install app button

A feature is a module exporting `register(app)`.

## Good to know
- Offline: the app opens without internet after the first visit, and map tiles you have viewed are
  cached. Search and loading new tiles need a connection.
- Look: neutral interface, color only for your folders; dark mode follows your system (map tiles are dimmed
  in dark mode: delete the `.leaflet-tile-pane` rule in style.css to keep them bright). For neutral pins
  everywhere, delete the `app.addPinColor(...)` line in js/features/folders.js.
- Leaflet (the map library) is loaded from unpkg.com the first time, then cached. To remove that
  dependency, download leaflet.js and leaflet.css (version 1.9.4) into a `vendor/` folder and
  point the two tags in index.html at them.
- After changing any app file, bump VERSION at the top of sw.js so installed copies update.
- Folders you create but leave empty, and tags no place uses yet, are remembered in this browser only; Export
  saves places (with their folder and tags), so those are not in a backup.
- Data lives in the browser (per browser, per address). Clearing site data deletes it, so Export now and then.
- Phones: the same app can be hosted on any static host with HTTPS and added to the home screen
  (Android Chrome, iPhone Safari). Places are stored per device; use Export / Restore to move them.

## Hosting it, and using it on a phone
The app is plain files, so any static host works (GitHub Pages, Netlify, Cloudflare Pages, ...). Phones need
an https address to install it; those hosts give you one.

1. Once, with internet: `python tools/vendor.py`. This downloads the map libraries into `vendor/`, so the app
   no longer depends on a CDN, starts offline from the first visit, and runs only your own files.
2. Before every publish: `python tools/release.py`. It rewrites the offline file list and the version number in
   sw.js. (Forget it and phones keep the old version.)
3. Upload the whole folder (serve.py and tools/ are not needed online, but harmless). GitHub Pages: create a
   repository, upload the files, then Settings > Pages > deploy from the main branch. The address will be
   https://YOUR-NAME.github.io/REPO-NAME/ . The app works from a sub-folder like that.
4. On the phone open that address. Android (Chrome): menu > Install app. iPhone (Safari): Share >
   Add to Home Screen (the app also explains this the first time).
5. Move your data: on the computer Export, send the file to the phone (email, Drive, AirDrop...), then on the
   phone More > Restore. Do this once per device; afterwards each device keeps its own list.
6. Updating: change files, run tools/release.py, upload again. Open copies show "A new version is ready"
   with a Reload button.

Good to know:
- Your places belong to the web address they were saved at (localhost:8765 on your computer, the hosted
  address on your phone), and to that browser. There is no automatic sync between devices.
- The hosted app is public (anyone with the link can open it) but contains none of your data: that stays on
  your devices.
- On a phone the list is a bottom sheet: drag the handle (or tap it, or use the arrow keys) between search-only,
  half and full height. It moves by itself: up for the add form, search and directions; down when you pick a
  place from the list. The round + button adds a place at the middle of the map; drag the pin to fine-tune.
- iPhone/Safari may clear a website's data after weeks of not opening it; installed home-screen apps are
  less affected. Export now and then.
- The free OpenStreetMap map, search and routing servers are for light, personal use.

## Language / Idioma

The app starts in Catalan. Switch to English from the More menu ("Idioma / Language"); the choice is remembered and included in backups.
All texts are written in English in the code and passed through `t()`; `js/core/lang-ca.js` maps them to Catalan (missing entries fall back to English).
To check for untranslated texts, run `python tools/check_i18n.py`. To add a language, add a `lang-xx.js` file and list it in `js/core/i18n.js`.

## Fixing a location by address

In the add/edit form, the "Address" line moves the pin: paste an address, press Enter (or "Cerca"), and the pin jumps there. If several places match you pick one from a list. Saving clears the "check location" flag as usual. The code is `js/features/address.js`.
