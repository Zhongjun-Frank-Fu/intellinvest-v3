/**
 * AlertConsumer — P04-S11-T04
 *
 * Consumes alerts from 5 Kafka topics (produced by Flink SQL jobs):
 * - chat.alerts.rapid-fire (CRITICAL)
 * - chat.alerts.command-flood (CRITICAL)
 * - chat.alerts.rapid-strategy (WARNING)
 * - chat.alerts.intent-oscillation (INFO)
 * - chat.alerts.low-confidence (INFO)
 *
 * Creates notifications via NotificationRepository.
 * CRITICAL alerts trigger admin escalation logging.
 *
 * Fire-and-forget: consumer errors are logged, never propagated to API.
 */

import type { FastifyBaseLogger } from 'fastify';

/** Minimal StreamBus subscribe interface (avoids circular deps) */
interface StreamSubscriber {
  subscribe(
    topic: string,
    groupId: string,
    handler: (msg: { key: string; value: unknown; timestamp: number }) => Promise<void>,
  ): Promise<void>;
}

/** Minimal notification creation interface */
interface NotificationCreator {
  create(dto: {
    userId: string;
    type: 'info' | 'warning' | 'success' | 'error' | 'action';
    title: string;
    description?: string;
  }): Promise<unknown>;
}

interface AlertPayload {
  userId: string;
  window_start: string;
  window_end: string;
  [key: string]: unknown;
}

const ALERT_TOPICS = [
  'chat.alerts.rapid-fire',
  'chat.alerts.intent-oscillation',
  'chat.alerts.low-confidence',
  'chat.alerts.rapid-strategy',
  'chat.alerts.command-flood',
] as const;

const SEVERITY_MAP: Record<string, 'info' | 'warning' | 'critical'> = {
  'chat.alerts.rapid-fire': 'critical',
  'chat.alerts.command-flood': 'critical',
  'chat.alerts.rapid-strategy': 'warning',
  'chat.alerts.intent-oscillation': 'info',
  'chat.alerts.low-confidence': 'info',
};

const TITLE_MAP: Record<string, string> = {
  'chat.alerts.rapid-fire': '高频消息检测',
  'chat.alerts.command-flood': '命令洪流检测',
  'chat.alerts.rapid-strategy': '频繁策略修改',
  'chat.alerts.intent-oscillation': '意图震荡检测',
  'chat.alerts.low-confidence': '低置信度语义识别',
};

export class AlertConsumer {
  private started = false;

  constructor(
    private readonly streamBus: StreamSubscriber,
    private readonly notificationRepo: NotificationCreator,
    private readonly logger: FastifyBaseLogger,
  ) {}

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    for (const topic of ALERT_TOPICS) {
      await this.streamBus.subscribe(topic, 'alert-consumer', async (msg) => {
        try {
          const alert = msg.value as AlertPayload;
          const severity = SEVERITY_MAP[topic] ?? 'info';

          this.logger.warn({ topic, alert, severity }, 'Alert triggered');

          // Persist to notifications table
          await this.notificationRepo.create({
            userId: alert.userId,
            type: severity === 'critical' ? 'error' : severity === 'warning' ? 'warning' : 'info',
            title: TITLE_MAP[topic] ?? topic,
            description: `窗口 ${alert.window_start} - ${alert.window_end}`,
          });

          // CRITICAL → admin escalation
          if (severity === 'critical') {
            this.logger.error(
              { topic, userId: alert.userId, alert },
              'CRITICAL alert — admin escalation',
            );
            // Future: Slack webhook / PagerDuty integration
          }
        } catch (err) {
          this.logger.error(
            { topic, error: err instanceof Error ? err.message : String(err) },
            'AlertConsumer handler error',
          );
        }
      });
    }

    this.logger.info({ topics: ALERT_TOPICS }, 'AlertConsumer started');
  }

  async stop(): Promise<void> {
    this.started = false;
    this.logger.info('AlertConsumer stopped');
  }

  isActive(): boolean {
    return this.started;
  }

  static getAlertTopics(): readonly string[] {
    return ALERT_TOPICS;
  }

  static getSeverity(topic: string): 'info' | 'warning' | 'critical' {
    return SEVERITY_MAP[topic] ?? 'info';
  }
}
