// Loads the map libraries (Leaflet and the pin-clustering plugin).
// Each is taken from vendor/ if you have downloaded it (python tools/vendor.py), which makes the app
// independent of any outside server and lets it start offline from the very first visit. Otherwise it
// comes from the unpkg CDN. A local file is only accepted if it really defines the library (a static host
// that answers a missing file with a web page would otherwise break the app).
// This is a classic script; main.js waits for window.__libsReady before it starts.
(function () {
  'use strict';
  var CDN = 'https://unpkg.com';
  var LIBS = [
    { name: 'Leaflet',
      css: ['vendor/leaflet.css', CDN + '/leaflet@1.9.4/dist/leaflet.css'],
      js: ['vendor/leaflet.js', CDN + '/leaflet@1.9.4/dist/leaflet.js'],
      ok: function () { return !!window.L && !!window.L.map; } },
    { name: 'Leaflet.markercluster',   // optional: without it the pins are drawn without clustering
      css: ['vendor/MarkerCluster.css', CDN + '/leaflet.markercluster@1.5.3/dist/MarkerCluster.css'],
      js: ['vendor/leaflet.markercluster.js', CDN + '/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js'],
      ok: function () { return !!(window.L && window.L.markerClusterGroup); } },
  ];
  // Library stylesheets go BEFORE style.css so that our own rules win.
  var anchor = document.querySelector('link[rel="stylesheet"][href$="style.css"]');

  function load(tag, url) {
    return new Promise(function (resolve, reject) {
      var el = document.createElement(tag);
      el.crossOrigin = 'anonymous';
      el.onload = function () { resolve(url); };
      el.onerror = function () { el.remove(); reject(new Error(url)); };
      if (tag === 'link') { el.rel = 'stylesheet'; el.href = url; document.head.insertBefore(el, anchor); }
      else { el.async = false; el.src = url; document.head.appendChild(el); }
    });
  }

  async function first(tag, urls, ok) {
    for (var i = 0; i < urls.length; i++) {
      try { await load(tag, urls[i]); if (!ok || ok()) return urls[i]; } catch (err) { /* try the next address */ }
    }
    return null;
  }

  window.__libsReady = (async function () {
    var sources = {};
    for (var i = 0; i < LIBS.length; i++) {
      await first('link', LIBS[i].css);
      sources[LIBS[i].name] = await first('script', LIBS[i].js, LIBS[i].ok);
    }
    window.__libSources = sources;
  })();
})();
