import express from 'express';
import { errorHandler } from './middleware.js';
import { adminRouter } from './routes/admin.js';
import { storeRouter, webhookRouter } from './routes/store.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(webhookRouter); // raw body, before the JSON parser
  app.use(express.json({ limit: '200kb' }));
  app.use(storeRouter);
  app.use('/admin', adminRouter);
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
  });
  app.use(errorHandler);
  return app;
}
