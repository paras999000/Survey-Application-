import 'dotenv/config';
import { createApp } from './app.js';
import { getDb } from './db.js';

const PORT = Number(process.env.PORT || 3000);

// Initialize SQLite database at startup
getDb();

const app = createApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Survey application running at http://0.0.0.0:${PORT}`);
});
