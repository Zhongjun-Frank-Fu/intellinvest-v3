import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema } from '../../utils/validate.js';
import { requireRole } from '../../utils/permissions.js';
import { z } from 'zod';

/**
 * Admin / Control Plane routes — Layer E (Operational / Config)
 *
 * Data Architecture Spec v0.1 §4.5:
 *  "Control system behavior. Needs version management,
 *   canary control, and rollback ability."
 *
 * All endpoints require authentication and admin role.
 */
export async function adminRoutes(app: FastifyInstance, container: Container) {
  const { featureFlagRepo, promptRepo } = container;

  // Shared hooks for all admin routes: authenticate + require admin role
  const adminHooks = {
    onRequest: [app.authenticate],
    preHandler: [requireRole('admin')],
  };

  // ═══════════ Feature Flags ═══════════

  // GET /flags — list all feature flags
  app.get('/flags', adminHooks, async (request) => {
    const flags = await featureFlagRepo.listFlags();
    return ok(request, { flags, count: flags.length });
  });

  // GET /flags/:key — get a specific flag
  app.get<{ Params: { key: string } }>(
    '/flags/:key',
    adminHooks,
    async (request) => {
      const flag = await featureFlagRepo.getFlag(request.params.key);
      if (!flag) return fail(request, 'NOT_FOUND', 'Flag not found');
      return ok(request, { flag });
    },
  );

  // PUT /flags/:key — set a flag value
  const setFlagSchema = z.object({
    enabled: z.boolean(),
  });
  app.put<{ Params: { key: string } }>(
    '/flags/:key',
    adminHooks,
    async (request, reply) => {
      const parsed = parseBodyWithSchema(request.body, setFlagSchema, request, reply);
      if (!parsed.ok) return parsed.response;
      const userId = (request as any).userId as string;
      await featureFlagRepo.setFlag(request.params.key, parsed.data.enabled, userId);
      const flag = await featureFlagRepo.getFlag(request.params.key);
      return ok(request, { flag });
    },
  );

  // ═══════════ Prompt Versions ═══════════

  // GET /prompts/:promptId — list all versions of a prompt
  app.get<{ Params: { promptId: string } }>(
    '/prompts/:promptId',
    adminHooks,
    async (request) => {
      const versions = await promptRepo.listVersions(request.params.promptId);
      return ok(request, { promptId: request.params.promptId, versions, count: versions.length });
    },
  );

  // GET /prompts/:promptId/:version — get specific version
  app.get<{ Params: { promptId: string; version: string } }>(
    '/prompts/:promptId/:version',
    adminHooks,
    async (request) => {
      const prompt = await promptRepo.getPromptVersion(
        request.params.promptId,
        request.params.version,
      );
      if (!prompt) return fail(request, 'NOT_FOUND', 'Prompt version not found');
      return ok(request, { prompt });
    },
  );

  // POST /prompts — create a new prompt version
  const createPromptSchema = z.object({
    prompt_id: z.string().min(1),
    version: z.string().min(1),
    use_case: z.string().min(1),
    system_prompt: z.string().min(1),
    user_template: z.string().min(1),
    model: z.string().min(1),
    max_tokens: z.number().int().positive(),
    temperature: z.string().default('0.7'),
    output_schema_ref: z.string().optional(),
  });
  app.post(
    '/prompts',
    adminHooks,
    async (request, reply) => {
      const parsed = parseBodyWithSchema(request.body, createPromptSchema, request, reply);
      if (!parsed.ok) return parsed.response;
      const userId = (request as any).userId as string;
      const prompt = await promptRepo.createVersion({
        promptId: parsed.data.prompt_id,
        version: parsed.data.version,
        useCase: parsed.data.use_case,
        systemPrompt: parsed.data.system_prompt,
        userTemplate: parsed.data.user_template,
        model: parsed.data.model,
        maxTokens: parsed.data.max_tokens,
        temperature: parsed.data.temperature,
        outputSchemaRef: parsed.data.output_schema_ref,
        createdBy: userId,
      });
      reply.status(201);
      return ok(request, { prompt });
    },
  );

  // POST /prompts/:promptId/activate/:version — activate a version
  app.post<{ Params: { promptId: string; version: string } }>(
    '/prompts/:promptId/activate/:version',
    adminHooks,
    async (request) => {
      await promptRepo.activateVersion(request.params.promptId, request.params.version);
      const active = await promptRepo.getActivePrompt(request.params.promptId);
      return ok(request, { activated: true, prompt: active });
    },
  );

  // GET /prompts/active/:useCase — get active prompt for a use case
  app.get<{ Params: { useCase: string } }>(
    '/prompts/active/:useCase',
    adminHooks,
    async (request) => {
      const prompt = await promptRepo.getActivePrompt(request.params.useCase);
      if (!prompt) return fail(request, 'NOT_FOUND', 'No active prompt for this use case');
      return ok(request, { prompt });
    },
  );
}
