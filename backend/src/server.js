import { app } from './app.js';
import { config } from './config.js';
import { checkDatabase } from './db.js';

try {
  await checkDatabase();
  app.listen(config.port, () => {
    console.log(`AI Fashion Studio API listening on http://localhost:${config.port}`);
    console.log(`AI provider: ${config.aiProvider}`);
  });
} catch (error) {
  console.error('Unable to start API. Verify MySQL configuration and schema.', error);
  process.exit(1);
}
