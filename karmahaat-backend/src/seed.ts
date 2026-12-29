/**
 * Seeds store settings, sample PIN codes and the 6 launch products (PRD 10.1).
 * Rupee prices, images, stock, HSN codes and warranty text are PLACEHOLDERS:
 * replace them with the real values from Prerana before launch.
 */
import mongoose from 'mongoose';
import { config } from './config.js';
import { PinCode, Product, Settings } from './models.js';

const img = (name: string) => `https://placehold.co/600x600?text=${encodeURIComponent(name)}`;

export const LAUNCH_PRODUCTS = [
  { slug: 'power-bank', name: 'Power bank', category: 'Gadgets', tags: ['charger', 'battery', 'powerbank'], kcPrice: 1000, pricePaise: 99900, stock: 50, hsnCode: '8507', warranty: '6 months [confirm]' },
  { slug: 'earphones', name: 'Earphones', category: 'Gadgets', tags: ['headphones', 'earbuds', 'audio'], kcPrice: 1000, pricePaise: 99900, stock: 50, hsnCode: '8518', warranty: '6 months [confirm]' },
  { slug: 'smartphone', name: 'Smartphone', category: 'Gadgets', tags: ['phone', 'mobile'], kcPrice: 10000, pricePaise: 999900, stock: 10, hsnCode: '8517', warranty: '1 year [confirm]' },
  {
    slug: 'laptop', name: 'Laptop', category: 'Gadgets', tags: ['computer', 'notebook'], kcPrice: 100000, pricePaise: 9999900, stock: 3, hsnCode: '8471',
    warranty: '1 year [confirm]', maxPerUser: 1, requiresApproval: true,
  },
  { slug: 'handbag', name: 'Handbag', category: 'Bags', tags: ['bag', 'purse', 'upcycled'], kcPrice: 500, pricePaise: 49900, stock: 100, hsnCode: '4202', warranty: '' },
  { slug: 'cotton-bag', name: 'Cotton tote bag', category: 'Bags', tags: ['bag', 'tote', 'cotton', 'shopping', 'gifts'], kcPrice: 500, pricePaise: 29900, stock: 100, hsnCode: '4202', warranty: '' },
];

export async function seed() {
  await Settings.updateOne({ _id: 'store' }, { $setOnInsert: { _id: 'store' } }, { upsert: true });
  await PinCode.bulkWrite(
    ['560001', '560034', '560095', '400001', '110001'].map((pin) => ({
      updateOne: { filter: { pin }, update: { $set: { pin, serviceable: true } }, upsert: true },
    })),
  );
  for (const p of LAUNCH_PRODUCTS) {
    await Product.updateOne(
      { slug: p.slug },
      { $setOnInsert: { ...p, description: `${p.name} [description to add]`, images: [img(p.name)], status: 'live', publishedAt: new Date(), partner: '[partner]' } },
      { upsert: true },
    );
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  mongoose
    .connect(config.MONGO_URI)
    .then(seed)
    .then(() => console.log('Seeded settings, PIN codes and 6 launch products.'))
    .finally(() => mongoose.disconnect());
}
