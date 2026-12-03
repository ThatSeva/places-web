// Where to open a place in Google Maps (photos, reviews, menus and other information).
//  1. A place imported from Google keeps its own Google Maps link: that opens the exact place page.
//  2. Otherwise a Google Maps search for its name (and address, when known), centred on the pin so the
//     right branch comes first. This usually lands on the business, but Google decides what to show.
// Only https links to Google Maps are ever reused; anything else in a saved link is ignored.

// An explicit list of Google's domains (a loose pattern would also accept look-alikes such as
// google.com.example.org). A saved link on any other Google domain simply falls back to the search link.
const GOOGLE_HOST = /^(www\.|maps\.)?google\.(com|es|fr|de|it|pt|nl|be|ch|at|ie|ca|pl|se|no|dk|fi|cz|gr|hu|ro|tr|ru|co\.uk|co\.in|co\.jp|co\.za|co\.nz|com\.au|com\.br|com\.mx|com\.ar|com\.tr)$/i;

function savedGoogleLink(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return '';
    const google = GOOGLE_HOST.test(u.hostname) && u.pathname.startsWith('/maps');
    const short = u.hostname === 'maps.app.goo.gl' || (u.hostname === 'goo.gl' && u.pathname.startsWith('/maps'));
    return google || short ? u.href : '';
  } catch { return ''; }
}

export function googleMapsUrl(place) {
  const saved = savedGoogleLink(place.url);
  if (saved) return saved;
  const query = encodeURIComponent([place.name, place.details && place.details.address].filter(Boolean).join(', '));
  return `https://www.google.com/maps/search/${query}/@${Number(place.lat).toFixed(6)},${Number(place.lng).toFixed(6)},17z`;
}
