import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config.js';
import { errorHandler } from './middleware.js';
import { adminRouter } from './routes/admin.js';
import { storeRouter, webhookRouter } from './routes/store.js';

// Static files live next to package.json; npm scripts and the Docker image run from there.
const root = process.cwd();
const allowedOrigins = new Set(config.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean));

function cors(req: Request, res: Response, next: NextFunction) {
  const origin = req.header('origin');
  if (origin && (allowedOrigins.has('*') || allowedOrigins.has(origin))) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    res.setHeader('access-control-allow-headers', 'authorization, content-type, idempotency-key');
    res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('access-control-max-age', '600');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(cors);
  app.use(webhookRouter); // raw body, before the JSON parser

  // API contract for the app (KAR-1205): the file, and a browsable page.
  app.get('/openapi.yaml', (_req, res) => {
    res.type('application/yaml').sendFile(path.join(root, 'openapi.yaml'));
  });
  app.get('/docs', (_req, res) => {
    res.type('html').send(DOCS_PAGE);
  });
  // Admin screens (KAR-1263): a static page that calls the /admin API with the admin's token.
  app.use('/admin-ui', express.static(path.join(root, 'public', 'admin')));
  if (config.STORAGE_MODE === 'local') {
    app.use('/uploads', express.static(path.resolve(config.UPLOAD_DIR), { maxAge: '1y', immutable: true, index: false }));
  }

  app.use(express.json({ limit: '200kb' }));
  app.use(storeRouter);
  app.use('/admin', adminRouter);
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
  });
  app.use(errorHandler);
  return app;
}

const DOCS_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Karma Haat API</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: '/openapi.yaml', dom_id: '#ui', persistAuthorization: true });</script>
</body></html>`;
