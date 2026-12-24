import { prepareTestDatabase } from '../../src/testing.js';

export default async function setup(): Promise<void> {
  const result = await prepareTestDatabase();
  console.info(`[database tests] ${new URL(result.url).pathname.slice(1)}: ${result.action}`);
}
