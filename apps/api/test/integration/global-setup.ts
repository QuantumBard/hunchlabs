import { prepareTestDatabase, testDatabaseUrl } from '@hunchlabs/database/testing';

export default async function setup(): Promise<void> {
  const { action } = await prepareTestDatabase(testDatabaseUrl());
  console.log(`[api tests] test database: ${action}`);
}
