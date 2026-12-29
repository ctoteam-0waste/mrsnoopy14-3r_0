import mongoose from 'mongoose';
import { createApp } from './app.js';
import { config } from './config.js';
import { startJobs } from './jobs.js';

async function main() {
  await mongoose.connect(config.MONGO_URI);
  await mongoose.syncIndexes();
  const app = createApp();
  app.listen(config.PORT, () => {
    console.log(`Karma Haat API on :${config.PORT} (karmaverse=${config.KARMAVERSE_MODE}, razorpay=${config.RAZORPAY_MODE})`);
  });
  startJobs();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
