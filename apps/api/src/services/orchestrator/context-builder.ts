/**
 * UserProfileEnricher — P04-S11-T05
 *
 * Reads the user's real-time behavioral profile from Redis
 * (populated by Flink → UserProfileConsumer) and produces a
 * context string for AI system prompt injection.
 *
 * Degradation: returns '' when Redis is unavailable or profile is empty.
 * Cost: single HGETALL (~0.5ms with Upstash) per AI request.
 *
 * Injected at OrchestratorService.buildContext() when FF_USER_PROFILE_ENRICHMENT=true.
 */

/** Minimal Redis-like interface for HGETALL */
interface RedisReader {
  hgetall(key: string): Promise<Record<string, string>>;
}

const REDIS_KEY_PREFIX = 'user-profile:';

export class UserProfileEnricher {
  constructor(private readonly redis: RedisReader | null) {}

  /**
   * Build a user profile context string for AI prompt injection.
   * Returns empty string if Redis is unavailable or profile is empty.
   */
  async buildUserProfileContext(userId: string): Promise<string> {
    if (!this.redis) return '';

    try {
      const profile = await this.redis.hgetall(`${REDIS_KEY_PREFIX}${userId}`);
      if (!profile || !profile.total_messages) return '';

      const experience = this.inferExperience(profile);
      return [
        '',
        'User behavior profile (auto-generated from interaction history):',
        `- Top interest: ${profile.top_intent ?? 'unknown'}`,
        `- Preferred language: ${profile.preferred_language ?? 'en'}`,
        `- Average confidence: ${parseFloat(profile.avg_confidence ?? '0').toFixed(2)}`,
        `- Experience level: ${experience}`,
        `- Total interactions: ${profile.total_messages}`,
        `- Last active: ${profile.last_active ?? 'unknown'}`,
        '',
        experience === 'beginner'
          ? 'Note: This user is a beginner. Use simple explanations, avoid jargon, provide more context.'
          : experience === 'advanced'
            ? 'Note: This user is experienced. Be concise, focus on data-driven insights and actionable recommendations.'
            : '',
      ].filter(Boolean).join('\n');
    } catch {
      // Redis unavailable — silent degradation
      return '';
    }
  }

  /**
   * Infer user experience level from profile metrics.
   */
  private inferExperience(profile: Record<string, string>): 'beginner' | 'intermediate' | 'advanced' {
    const messages = parseInt(profile.total_messages ?? '0', 10);
    const confidence = parseFloat(profile.avg_confidence ?? '0');

    if (messages > 200 && confidence > 0.7) return 'advanced';
    if (messages > 50) return 'intermediate';
    return 'beginner';
  }
}
