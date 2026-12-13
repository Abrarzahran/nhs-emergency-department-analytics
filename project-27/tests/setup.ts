import 'fake-indexeddb/auto';
import { setDataKey } from '@/db/encryption';

// The database is encrypted at the storage layer, so tests that touch it need a data key. This one is a fixed, obviously synthetic test value.
setDataKey(new Uint8Array(32).fill(7));
