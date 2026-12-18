// Feature: "check location" flag. Places whose position is a best guess (for example imported
// from a Google link that only gives a rough area) carry a `check` note. This adds a tag to their
// list row; the details popup shows the note and a "Location is correct" button.
import { t } from '../core/i18n.js';

export function register(app) {
  app.addRowSuffix((p) => (p.check ? { text: t('check location'), class: 'warn' } : ''));

  // Saving the edit form (which is how you move a pin) counts as having checked the place.
  const update = app.store.update.bind(app.store);
  app.store.update = (id, fields) => update(id, 'lat' in fields && 'lng' in fields ? { ...fields, check: '' } : fields);
}
