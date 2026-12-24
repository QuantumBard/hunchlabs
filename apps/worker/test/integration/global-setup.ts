import { prepareTestDatabase } from '@hunchlabs/database/testing';

export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://hunchlabs:hunchlabs@localhost:5432/hunchlabs_money_test?schema=public';
  const { action } = await prepareTestDatabase(url);
  console.log(`[worker tests] test database: ${action}`);
}
