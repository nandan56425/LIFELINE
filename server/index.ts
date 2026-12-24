import { createApp, db } from './app';

const parsedPort = Number.parseInt(process.env.PORT || '8787', 10);
const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8787;
const app = createApp();

const server = app.listen(port, '127.0.0.1', () => {
  const mode = process.env.NODE_ENV === 'production' ? 'production' : 'development';
  console.log(`LIFELINE API ready on http://127.0.0.1:${port} (${mode})`);
  if (process.env.NODE_ENV === 'production') {
    console.log(`Open LIFELINE at http://127.0.0.1:${port}`);
  } else {
    console.log('Start the web interface with "npm run dev" and open http://127.0.0.1:5173');
  }
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // Ignore close errors during shutdown.
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
