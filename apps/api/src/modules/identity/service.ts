import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';

export class IdentityService {
  constructor(
    private container: Container,
    private jwt: FastifyInstance['jwt'],
  ) {}

  /** Sign a short-lived access token (default 15m). */
  signAccessToken(userId: string, role = 'user'): string {
    return this.jwt.sign(
      { sub: userId, role, type: 'access' as const },
      { expiresIn: this.container.env.JWT_EXPIRY },
    );
  }

  /** Sign a long-lived refresh token (default 7d). */
  signRefreshToken(userId: string, role = 'user'): string {
    return this.jwt.sign(
      { sub: userId, role, type: 'refresh' as const },
      { expiresIn: this.container.env.REFRESH_TOKEN_EXPIRY },
    );
  }

  async register(email: string, password: string, displayName: string) {
    const existing = await this.container.userRepo.findByEmail(email);
    if (existing) {
      return { error: 'EMAIL_EXISTS' as const };
    }

    const passwordHash = await hashPassword(password);
    const user = await this.container.userRepo.create({
      email,
      passwordHash,
      displayName,
    });

    const accessToken = this.signAccessToken(user.id, (user as any).role ?? 'user');
    const refreshToken = this.signRefreshToken(user.id, (user as any).role ?? 'user');

    return { user, accessToken, refreshToken };
  }

  async login(email: string, password: string) {
    const user = await this.container.userRepo.findByEmail(email);
    if (!user) {
      return { error: 'INVALID_CREDENTIALS' as const };
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return { error: 'INVALID_CREDENTIALS' as const };
    }

    const accessToken = this.signAccessToken(user.id, (user as any).role ?? 'user');
    const refreshToken = this.signRefreshToken(user.id, (user as any).role ?? 'user');

    return { user, accessToken, refreshToken };
  }

  async getProfile(userId: string) {
    return this.container.userRepo.findById(userId);
  }

  async updateProfile(
    userId: string,
    data: { displayName?: string; onboardingStatus?: 'pending' | 'in_progress' | 'completed'; status?: 'active' | 'suspended' | 'deleted' },
  ) {
    return this.container.userRepo.update(userId, data);
  }

  async findById(userId: string) {
    return this.container.userRepo.findById(userId);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.container.userRepo.findById(userId);
    if (!user) throw new Error('User not found');

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) throw new Error('Invalid current password');

    const newHash = await hashPassword(newPassword);
    return this.container.userRepo.update(userId, { passwordHash: newHash });
  }
}
