/** Makes data/price-index.bin (see priceIndex.ts), in a process of its own so the site keeps answering meanwhile. Started by history.ts. */
import { setPriority } from 'node:os';
import { buildPriceIndex } from './priceIndex.ts';

const [archive, file] = process.argv.slice(2);
try {
  setPriority(10);
} catch {
  /* only a courtesy to the site */
}
buildPriceIndex(archive!, file!);
