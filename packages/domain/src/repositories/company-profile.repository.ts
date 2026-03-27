import { eq } from 'drizzle-orm';
import { companyProfiles } from '../schema/company-profiles.js';
import type { DatabaseClient } from '../db.js';

export class CompanyProfileRepository {
  constructor(private db: DatabaseClient) {}

  /** Upsert a company profile by symbol. */
  async upsertProfile(data: {
    symbol: string;
    name: string;
    sector?: string;
    industry?: string;
    marketCap?: string;
    description?: string;
    ceo?: string;
    website?: string;
    employees?: number;
    ipoDate?: string;
    exchange?: string;
    country?: string;
    logoUrl?: string;
    source: string;
  }) {
    const now = new Date().toISOString();
    await this.db
      .insert(companyProfiles)
      .values(data)
      .onConflictDoUpdate({
        target: companyProfiles.symbol,
        set: { ...data, updatedAt: now },
      });
  }

  /** Get a company profile by symbol. */
  async getProfile(symbol: string) {
    const result = await this.db
      .select()
      .from(companyProfiles)
      .where(eq(companyProfiles.symbol, symbol))
      .limit(1);
    return result[0] ?? null;
  }

  /** Find profiles by sector. */
  async findBySector(sector: string, limit = 50) {
    return this.db
      .select()
      .from(companyProfiles)
      .where(eq(companyProfiles.sector, sector))
      .limit(limit);
  }
}
