/**
 * Local API with an in-memory MongoDB (no install needed), seeded with the launch products.
 * Data is lost when it stops. For development only: `npm run dev:memory`.
 */
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from './app.js';
import { config } from './config.js';
import { startJobs } from './jobs.js';
import { seed } from './seed.js';

const rs = await MongoMemoryReplSet.create({
  binary: { version: process.env.MONGOMS_VERSION ?? '7.0.14' },
  instanceOpts: [{ launchTimeout: 120_000 }],
  replSet: { count: 1, storageEngine: 'wiredTiger' },
});
await mongoose.connect(rs.getUri('karmahaat'));
await mongoose.syncIndexes();
await seed();
createApp().listen(config.PORT, () => {
  console.log(`Karma Haat API (in-memory DB) on http://localhost:${config.PORT}`);
  console.log('Try: curl http://localhost:%d/products   Auth header: "Authorization: Bearer dev:user1" (admin: dev:ops1:admin)', config.PORT);
});
startJobs();
