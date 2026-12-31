// Runs before the unit tests, because `bunfig.toml` names it. Its hook runs once, after the last test.

import { afterAll } from 'bun:test';
import { removeTemporaryFolders } from './temporary-folder.ts';

afterAll(removeTemporaryFolders);
