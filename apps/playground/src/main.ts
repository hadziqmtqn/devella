import { SCHEMA_VERSION } from '@devella/web';

// Marks the page once @devella/web has loaded; the sample Playwright spec waits for it.
document.body.dataset.schemaVersion = String(SCHEMA_VERSION);
