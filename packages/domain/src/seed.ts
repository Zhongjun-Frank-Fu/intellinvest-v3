import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema/index.js';
import { users } from './schema/users.js';
import { userGoals } from './schema/strategies.js';
import { portfolios } from './schema/portfolios.js';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

async function seed() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });

  console.log('Seeding database...');

  // 1. Demo user
  const [demoUser] = await db
    .insert(users)
    .values({
      email: 'demo@intellinvest.dev',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$placeholder',
      displayName: 'Demo User',
      status: 'active',
      onboardingStatus: 'completed',
    })
    .returning();

  console.log(`  Created user: ${demoUser!.email}`);

  // 2. Sample goal
  const [goal] = await db
    .insert(userGoals)
    .values({
      userId: demoUser!.id,
      title: 'Retirement Fund',
      description: 'Build a diversified retirement portfolio',
      targetAmount: '500000',
      targetDate: '2045-01-01',
      priority: 1,
      status: 'active',
    })
    .returning();

  console.log(`  Created goal: ${goal!.title}`);

  // 3. Sample portfolio
  const [portfolio] = await db
    .insert(portfolios)
    .values({
      userId: demoUser!.id,
      name: 'Main Portfolio',
      portfolioType: 'paper',
      baseCurrency: 'USD',
      status: 'active',
    })
    .returning();

  console.log(`  Created portfolio: ${portfolio!.name}`);

  console.log('Seed complete.');
  client.close();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
