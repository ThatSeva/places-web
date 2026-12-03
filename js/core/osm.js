// Turn an OpenStreetMap search result into the contact details kept on a place.
// OpenStreetMap data is volunteer-made: many places have no hours or phone at all.

const clean = (v) => (v == null ? '' : String(v).trim());

function webAddress(value) {
  const v = clean(value);
  if (!v) return '';
  const url = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
  return /^https?:\/\//i.test(url) ? url : '';       // only web links, nothing like javascript:
}

function formatAddress(a) {
  if (!a) return '';
  const street = a.road || a.pedestrian || a.footway || a.path || '';
  const line1 = street && a.house_number ? `${street}, ${a.house_number}` : street;
  const line2 = [a.postcode, a.city || a.town || a.village || a.municipality].filter(Boolean).join(' ');
  return [line1, line2].filter(Boolean).join(', ');
}

// -> { hours, phone, website, email, address, source: 'osm', fetched } or null when there is nothing.
export function detailsFromResult(result) {
  if (!result) return null;
  const t = result.osmTags || {};
  const details = {
    hours: clean(t.opening_hours),
    phone: clean(t.phone || t['contact:phone'] || t.mobile || t['contact:mobile']),
    website: webAddress(t.website || t['contact:website'] || t.url),
    email: clean(t.email || t['contact:email']),
    address: formatAddress(result.address),
  };
  if (!Object.values(details).some(Boolean)) return null;
  return { ...details, source: 'osm', fetched: Date.now() };
}

export { webAddress };
