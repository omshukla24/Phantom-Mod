import { Devvit } from '@devvit/public-api';

Devvit.configure({
  redis: true,
  redditAPI: true,
});

import './settings.js';
import './handlers/onPostSubmit.js';
import './handlers/findDuplicates.js';
import './handlers/retention.js';
import './handlers/dashboard.js';
import './handlers/statsMenu.js';

export default Devvit;
