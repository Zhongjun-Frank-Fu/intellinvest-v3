CREATE TABLE `ai_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`trace_id` text NOT NULL,
	`use_case` text NOT NULL,
	`prompt_id` text NOT NULL,
	`prompt_version` text NOT NULL,
	`provider_id` text NOT NULL,
	`model_id` text NOT NULL,
	`input_hash` text NOT NULL,
	`output_valid` integer NOT NULL,
	`fallback_used` integer DEFAULT false NOT NULL,
	`latency_ms` integer NOT NULL,
	`token_input` integer NOT NULL,
	`token_output` integer NOT NULL,
	`error_message` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_runs_created_at_idx` ON `ai_runs` (`created_at`);--> statement-breakpoint
CREATE TABLE `ai_task_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`use_case` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`input` text,
	`output` text,
	`error_message` text,
	`ai_run_id` text,
	`trace_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`started_at` text,
	`completed_at` text
);
--> statement-breakpoint
CREATE INDEX `ai_task_runs_user_id_idx` ON `ai_task_runs` (`user_id`);--> statement-breakpoint
CREATE INDEX `ai_task_runs_status_idx` ON `ai_task_runs` (`status`);--> statement-breakpoint
CREATE INDEX `ai_task_runs_trace_id_idx` ON `ai_task_runs` (`trace_id`);--> statement-breakpoint
CREATE TABLE `analyst_ratings` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`analyst_name` text,
	`firm` text NOT NULL,
	`rating` text NOT NULL,
	`target_price` text,
	`published_at` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `analyst_ratings_symbol_idx` ON `analyst_ratings` (`symbol`);--> statement-breakpoint
CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`trace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_type` text NOT NULL,
	`module` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`before_snapshot` text,
	`after_snapshot` text,
	`metadata` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `candidate_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_id` text NOT NULL,
	`generation_run_id` text NOT NULL,
	`task_type` text NOT NULL,
	`summary` text NOT NULL,
	`reasoning` text NOT NULL,
	`target_assets` text NOT NULL,
	`priority_hint` text NOT NULL,
	`needs_further_decomposition` integer DEFAULT false NOT NULL,
	`expansion_hints` text,
	`complexity_score` integer,
	`route_decision` text,
	`confidence` real,
	`supersedes_task_id` text,
	`validation_status` text,
	`validation_errors` text,
	`materialized_task_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`materialized_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ct_generation_run_id_idx` ON `candidate_tasks` (`generation_run_id`);--> statement-breakpoint
CREATE INDEX `ct_materialized_task_id_idx` ON `candidate_tasks` (`materialized_task_id`);--> statement-breakpoint
CREATE TABLE `company_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`name` text NOT NULL,
	`sector` text,
	`industry` text,
	`market_cap` text,
	`description` text,
	`ceo` text,
	`website` text,
	`employees` integer,
	`ipo_date` text,
	`exchange` text,
	`country` text,
	`logo_url` text,
	`source` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `company_profiles_symbol_unique` ON `company_profiles` (`symbol`);--> statement-breakpoint
CREATE TABLE `connector_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`connector_type` text NOT NULL,
	`provider_name` text NOT NULL,
	`status` text DEFAULT 'disconnected' NOT NULL,
	`credentials_ref` text NOT NULL,
	`metadata` text,
	`last_synced_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `connector_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`connector_account_id` text NOT NULL,
	`action_type` text NOT NULL,
	`payload` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`result` text,
	`error_message` text,
	`idempotency_key` text NOT NULL,
	`trace_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`connector_account_id`) REFERENCES `connector_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `connector_actions_idempotency_key_idx` ON `connector_actions` (`idempotency_key`);--> statement-breakpoint
CREATE TABLE `constraint_violations` (
	`id` text PRIMARY KEY NOT NULL,
	`generation_run_id` text NOT NULL,
	`constraint_type` text NOT NULL,
	`constraint_key` text NOT NULL,
	`current_value` text,
	`threshold_value` text,
	`severity` text NOT NULL,
	`description` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `cv_generation_run_id_idx` ON `constraint_violations` (`generation_run_id`);--> statement-breakpoint
CREATE TABLE `conversation_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`card_data` text,
	`emotion` text,
	`setup_state` text,
	`session_state` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `conversations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `conv_messages_conversation_id_idx` ON `conversation_messages` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text DEFAULT 'New Conversation' NOT NULL,
	`context` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`session_state` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `conversations_user_id_idx` ON `conversations` (`user_id`);--> statement-breakpoint
CREATE INDEX `conversations_user_status_idx` ON `conversations` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `daily_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`scheduled_date` text NOT NULL,
	`category` text DEFAULT 'should' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`completion_note` text,
	`completed_at` text,
	`refresh_reason` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `daily_tasks_task_id_idx` ON `daily_tasks` (`task_id`);--> statement-breakpoint
CREATE INDEX `daily_tasks_scheduled_date_idx` ON `daily_tasks` (`scheduled_date`);--> statement-breakpoint
CREATE TABLE `domain_events` (
	`id` text PRIMARY KEY NOT NULL,
	`event_type` text NOT NULL,
	`trace_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_type` text NOT NULL,
	`source_module` text NOT NULL,
	`payload` text NOT NULL,
	`schema_version` text NOT NULL,
	`occurred_at` text NOT NULL,
	`recorded_at` text DEFAULT (datetime('now')) NOT NULL,
	`processed_at` text
);
--> statement-breakpoint
CREATE INDEX `de_event_type_occurred_idx` ON `domain_events` (`event_type`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `de_trace_id_idx` ON `domain_events` (`trace_id`);--> statement-breakpoint
CREATE INDEX `de_actor_id_idx` ON `domain_events` (`actor_id`);--> statement-breakpoint
CREATE TABLE `earnings_calendar` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`earnings_date` text NOT NULL,
	`fiscal_quarter` text,
	`eps_estimate` text,
	`eps_actual` text,
	`revenue_estimate` text,
	`revenue_actual` text,
	`source` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `earnings_symbol_date_idx` ON `earnings_calendar` (`symbol`,`earnings_date`);--> statement-breakpoint
CREATE TABLE `economic_indicators` (
	`id` text PRIMARY KEY NOT NULL,
	`indicator_name` text NOT NULL,
	`value` text NOT NULL,
	`period` text NOT NULL,
	`released_at` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `econ_ind_name_period_idx` ON `economic_indicators` (`indicator_name`,`period`);--> statement-breakpoint
CREATE TABLE `embeddings` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`chunk_index` integer DEFAULT 0 NOT NULL,
	`content_hash` text NOT NULL,
	`embedding_model` text NOT NULL,
	`dimensions` integer NOT NULL,
	`vector` text NOT NULL,
	`metadata` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `emb_entity_chunk_model_idx` ON `embeddings` (`entity_type`,`entity_id`,`chunk_index`,`embedding_model`);--> statement-breakpoint
CREATE TABLE `eval_results` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`use_case` text NOT NULL,
	`test_case_id` text NOT NULL,
	`dimension` text NOT NULL,
	`metric_name` text NOT NULL,
	`score` real NOT NULL,
	`passed` integer NOT NULL,
	`reason` text,
	`prompt_id` text,
	`prompt_version` text,
	`ai_run_id` text,
	`eval_tokens_used` integer,
	`eval_latency_ms` integer,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `eval_results_run_id_idx` ON `eval_results` (`run_id`);--> statement-breakpoint
CREATE INDEX `eval_results_dimension_idx` ON `eval_results` (`dimension`);--> statement-breakpoint
CREATE INDEX `eval_results_test_case_idx` ON `eval_results` (`test_case_id`);--> statement-breakpoint
CREATE INDEX `eval_results_use_case_idx` ON `eval_results` (`use_case`);--> statement-breakpoint
CREATE TABLE `eval_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`status` text NOT NULL,
	`dataset_version` text,
	`total_cases` integer,
	`passed_cases` integer,
	`failed_cases` integer,
	`total_eval_tokens` integer,
	`total_ai_tokens` integer,
	`duration_ms` integer,
	`git_commit` text,
	`git_branch` text,
	`summary` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `eval_runs_created_at_idx` ON `eval_runs` (`created_at`);--> statement-breakpoint
CREATE INDEX `eval_runs_mode_idx` ON `eval_runs` (`mode`);--> statement-breakpoint
CREATE TABLE `execution_intents` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`portfolio_id` text NOT NULL,
	`daily_task_id` text,
	`intent_type` text NOT NULL,
	`symbol` text NOT NULL,
	`quantity` text NOT NULL,
	`rationale` text,
	`risk_level` text NOT NULL,
	`risk_warnings` text DEFAULT '[]' NOT NULL,
	`status` text DEFAULT 'proposed' NOT NULL,
	`proposed_by` text NOT NULL,
	`ai_run_id` text,
	`expires_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`portfolio_id`) REFERENCES `portfolios`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `feature_flags` (
	`id` text PRIMARY KEY NOT NULL,
	`flag_key` text NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`description` text,
	`scope` text DEFAULT 'global' NOT NULL,
	`metadata` text,
	`updated_by` text,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `feature_flags_flag_key_unique` ON `feature_flags` (`flag_key`);--> statement-breakpoint
CREATE TABLE `financial_statements` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`statement_type` text NOT NULL,
	`period` text NOT NULL,
	`fiscal_date` text NOT NULL,
	`filed_date` text,
	`data` text NOT NULL,
	`source` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_stmt_unique_idx` ON `financial_statements` (`symbol`,`statement_type`,`period`,`fiscal_date`);--> statement-breakpoint
CREATE TABLE `intent_misses` (
	`id` text PRIMARY KEY NOT NULL,
	`message` text NOT NULL,
	`detected_intent` text,
	`confidence` real DEFAULT 0 NOT NULL,
	`actual_intent` text,
	`core_state` text,
	`ai_fallback_used` integer DEFAULT false NOT NULL,
	`ai_confirm_used` integer DEFAULT false NOT NULL,
	`user_feedback` text,
	`user_correct_intent` text,
	`user_comment` text,
	`language` text DEFAULT 'en' NOT NULL,
	`conversation_id` text,
	`user_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `intent_misses_created_at_idx` ON `intent_misses` (`created_at`);--> statement-breakpoint
CREATE INDEX `intent_misses_detected_idx` ON `intent_misses` (`detected_intent`);--> statement-breakpoint
CREATE INDEX `intent_misses_feedback_idx` ON `intent_misses` (`user_feedback`);--> statement-breakpoint
CREATE TABLE `market_movers` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`name` text NOT NULL,
	`price` text NOT NULL,
	`change_pct` text NOT NULL,
	`volume` integer,
	`mover_type` text NOT NULL,
	`snapshot_date` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `market_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`snapshot_date` text NOT NULL,
	`snapshot_time` text NOT NULL,
	`indices` text NOT NULL,
	`trend_bias` text NOT NULL,
	`volatility_regime` text NOT NULL,
	`key_drivers` text DEFAULT '[]' NOT NULL,
	`source` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `news_items` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`summary` text,
	`source_name` text NOT NULL,
	`source_url` text NOT NULL,
	`published_at` text NOT NULL,
	`relevance_score` text NOT NULL,
	`symbols` text DEFAULT '[]' NOT NULL,
	`sentiment` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`icon` text DEFAULT 'info' NOT NULL,
	`href` text,
	`read` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `ohlcv_bars` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`bar_date` text NOT NULL,
	`timeframe` text NOT NULL,
	`open` text NOT NULL,
	`high` text NOT NULL,
	`low` text NOT NULL,
	`close` text NOT NULL,
	`volume` integer,
	`adj_close` text,
	`source` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ohlcv_symbol_date_tf_idx` ON `ohlcv_bars` (`symbol`,`bar_date`,`timeframe`);--> statement-breakpoint
CREATE INDEX `ohlcv_symbol_date_idx` ON `ohlcv_bars` (`symbol`,`bar_date`);--> statement-breakpoint
CREATE TABLE `order_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`execution_intent_id` text NOT NULL,
	`portfolio_id` text NOT NULL,
	`order_type` text NOT NULL,
	`side` text NOT NULL,
	`symbol` text NOT NULL,
	`quantity` text NOT NULL,
	`limit_price` text,
	`time_in_force` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`approved_by` text NOT NULL,
	`approved_at` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`execution_intent_id`) REFERENCES `execution_intents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`portfolio_id`) REFERENCES `portfolios`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_requests_idempotency_key_idx` ON `order_requests` (`idempotency_key`);--> statement-breakpoint
CREATE TABLE `order_results` (
	`id` text PRIMARY KEY NOT NULL,
	`order_request_id` text NOT NULL,
	`external_order_id` text,
	`filled_quantity` text NOT NULL,
	`filled_price` text NOT NULL,
	`commission` text,
	`status` text NOT NULL,
	`raw_response` text,
	`completed_at` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`order_request_id`) REFERENCES `order_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `portfolio_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`portfolio_id` text NOT NULL,
	`snapshot_date` text NOT NULL,
	`total_value` text NOT NULL,
	`cash_balance` text NOT NULL,
	`invested_value` text NOT NULL,
	`day_pnl` text,
	`day_pnl_pct` text,
	`total_pnl` text,
	`total_pnl_pct` text,
	`positions_data` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ps_portfolio_date_idx` ON `portfolio_snapshots` (`portfolio_id`,`snapshot_date`);--> statement-breakpoint
CREATE TABLE `portfolios` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`connector_account_id` text,
	`name` text NOT NULL,
	`portfolio_type` text NOT NULL,
	`base_currency` text DEFAULT 'USD' NOT NULL,
	`initial_cash` text DEFAULT '100000',
	`linked_strategy_id` text,
	`linked_goal_id` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`linked_strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`linked_goal_id`) REFERENCES `user_goals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `portfolios_user_id_idx` ON `portfolios` (`user_id`);--> statement-breakpoint
CREATE TABLE `positions` (
	`id` text PRIMARY KEY NOT NULL,
	`portfolio_id` text NOT NULL,
	`symbol` text NOT NULL,
	`asset_type` text NOT NULL,
	`quantity` text NOT NULL,
	`cost_basis` text NOT NULL,
	`current_price` text,
	`market_value` text,
	`unrealized_pnl` text,
	`last_synced_at` text,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`portfolio_id`) REFERENCES `portfolios`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `positions_portfolio_id_idx` ON `positions` (`portfolio_id`);--> statement-breakpoint
CREATE TABLE `prompt_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`prompt_id` text NOT NULL,
	`version` text NOT NULL,
	`use_case` text NOT NULL,
	`system_prompt` text NOT NULL,
	`user_template` text NOT NULL,
	`model` text NOT NULL,
	`max_tokens` integer NOT NULL,
	`temperature` text NOT NULL,
	`output_schema_ref` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_by` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pv_prompt_version_idx` ON `prompt_versions` (`prompt_id`,`version`);--> statement-breakpoint
CREATE INDEX `pv_use_case_idx` ON `prompt_versions` (`use_case`);--> statement-breakpoint
CREATE TABLE `published_strategies` (
	`id` text PRIMARY KEY NOT NULL,
	`strategy_id` text NOT NULL,
	`author_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`risk_level` text NOT NULL,
	`expected_return` text,
	`status` text DEFAULT 'published' NOT NULL,
	`clone_count` integer DEFAULT 0 NOT NULL,
	`avg_rating` text DEFAULT '0' NOT NULL,
	`review_count` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reports` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`report_type` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`current_version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'generating' NOT NULL,
	`content` text,
	`strategy_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sector_performance` (
	`id` text PRIMARY KEY NOT NULL,
	`sector` text NOT NULL,
	`change_pct` text NOT NULL,
	`snapshot_date` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `semantic_context_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`conversation_id` text,
	`tickers` text DEFAULT '[]' NOT NULL,
	`sectors` text DEFAULT '[]' NOT NULL,
	`style_hints` text DEFAULT '[]' NOT NULL,
	`risk_preference` text,
	`time_horizon` text,
	`dialog_act` text DEFAULT 'inquiry' NOT NULL,
	`is_complex` integer DEFAULT false NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `scs_user_id_idx` ON `semantic_context_snapshots` (`user_id`);--> statement-breakpoint
CREATE INDEX `scs_user_created_idx` ON `semantic_context_snapshots` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `semantic_feedback_signals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`signal_type` text NOT NULL,
	`outcome` text NOT NULL,
	`tickers` text DEFAULT '[]' NOT NULL,
	`sectors` text DEFAULT '[]' NOT NULL,
	`source_entity_id` text,
	`trace_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sfs_user_id_idx` ON `semantic_feedback_signals` (`user_id`);--> statement-breakpoint
CREATE INDEX `sfs_user_ticker_idx` ON `semantic_feedback_signals` (`user_id`,`signal_type`);--> statement-breakpoint
CREATE TABLE `sentiment_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`snapshot_date` text NOT NULL,
	`sentiment_regime` text NOT NULL,
	`fear_greed_index` integer NOT NULL,
	`confidence` text NOT NULL,
	`data_sources` text NOT NULL,
	`ai_run_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `stock_quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`price` text NOT NULL,
	`change` text NOT NULL,
	`change_pct` text NOT NULL,
	`volume` integer,
	`market_cap` text,
	`pe_ratio` text,
	`day_high` text,
	`day_low` text,
	`open` text,
	`previous_close` text,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_quotes_symbol_unique` ON `stock_quotes` (`symbol`);--> statement-breakpoint
CREATE TABLE `strategies` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`goal_id` text NOT NULL,
	`name` text NOT NULL,
	`current_version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`goal_id`) REFERENCES `user_goals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `strategies_user_id_idx` ON `strategies` (`user_id`);--> statement-breakpoint
CREATE INDEX `strategies_goal_id_idx` ON `strategies` (`goal_id`);--> statement-breakpoint
CREATE TABLE `strategy_clones` (
	`id` text PRIMARY KEY NOT NULL,
	`published_strategy_id` text NOT NULL,
	`user_id` text NOT NULL,
	`cloned_strategy_id` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`published_strategy_id`) REFERENCES `published_strategies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cloned_strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `strategy_feature_vectors` (
	`id` text PRIMARY KEY NOT NULL,
	`strategy_id` text NOT NULL,
	`return_score` text DEFAULT '0' NOT NULL,
	`risk_score` text DEFAULT '0' NOT NULL,
	`consistency_score` text DEFAULT '0' NOT NULL,
	`engagement_score` text DEFAULT '0' NOT NULL,
	`complexity_score` text DEFAULT '0' NOT NULL,
	`vector_data` text,
	`computed_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `strategy_feature_vectors_strategy_id_unique` ON `strategy_feature_vectors` (`strategy_id`);--> statement-breakpoint
CREATE TABLE `strategy_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`published_strategy_id` text NOT NULL,
	`author_id` text NOT NULL,
	`rating` integer NOT NULL,
	`comment` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`published_strategy_id`) REFERENCES `published_strategies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `strategy_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`strategy_id` text NOT NULL,
	`version` integer NOT NULL,
	`methodology` text NOT NULL,
	`asset_allocation` text NOT NULL,
	`risk_parameters` text NOT NULL,
	`constraints` text,
	`rationale` text,
	`ai_run_id` text,
	`change_reason` text,
	`fitness_score` integer,
	`fitness_evaluated_at` text,
	`expected_return` real,
	`risk_score` real,
	`diversification_score` real,
	`max_drawdown_estimate` real,
	`sharpe_estimate` real,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`strategy_id`) REFERENCES `strategies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `strategy_versions_strategy_id_idx` ON `strategy_versions` (`strategy_id`);--> statement-breakpoint
CREATE TABLE `tactics` (
	`id` text PRIMARY KEY NOT NULL,
	`strategy_version_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`action_type` text NOT NULL,
	`target_asset` text,
	`frequency` text NOT NULL,
	`parameters` text,
	`priority` integer DEFAULT 3 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`ai_run_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`strategy_version_id`) REFERENCES `strategy_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tactics_strategy_version_id_idx` ON `tactics` (`strategy_version_id`);--> statement-breakpoint
CREATE TABLE `task_evidence_refs` (
	`id` text PRIMARY KEY NOT NULL,
	`candidate_task_id` text NOT NULL,
	`ref_type` text NOT NULL,
	`ref_id` text NOT NULL,
	`detail` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ter_candidate_task_id_idx` ON `task_evidence_refs` (`candidate_task_id`);--> statement-breakpoint
CREATE TABLE `task_generation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`tactic_id` text NOT NULL,
	`trigger` text NOT NULL,
	`model` text,
	`prompt_version` text,
	`system_prompt_hash` text,
	`input_hash` text,
	`output_hash` text,
	`latency_ms` integer,
	`token_input` integer,
	`token_output` integer,
	`validation_result` text,
	`candidates_produced` integer DEFAULT 0,
	`candidates_valid` integer DEFAULT 0,
	`decomposition_depth` integer DEFAULT 0,
	`stopped_reason` text,
	`skipped_areas` text,
	`source` text DEFAULT 'rule' NOT NULL,
	`parent_run_id` text,
	`ai_run_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `tgr_user_id_idx` ON `task_generation_runs` (`user_id`);--> statement-breakpoint
CREATE INDEX `tgr_tactic_id_idx` ON `task_generation_runs` (`tactic_id`);--> statement-breakpoint
CREATE INDEX `tgr_created_at_idx` ON `task_generation_runs` (`created_at`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`tactic_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`action_type` text NOT NULL,
	`target_asset` text,
	`target_quantity` text,
	`due_date` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`candidate_task_type` text,
	`generation_run_id` text,
	`superseded_by_task_id` text,
	`confidence_score` real,
	`ai_run_id` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`tactic_id`) REFERENCES `tactics`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tasks_tactic_id_idx` ON `tasks` (`tactic_id`);--> statement-breakpoint
CREATE INDEX `tasks_generation_run_id_idx` ON `tasks` (`generation_run_id`);--> statement-breakpoint
CREATE TABLE `technical_indicators` (
	`id` text PRIMARY KEY NOT NULL,
	`symbol` text NOT NULL,
	`indicator_data` text NOT NULL,
	`source` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `technical_indicators_symbol_unique` ON `technical_indicators` (`symbol`);--> statement-breakpoint
CREATE TABLE `user_behavior_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`event_type` text NOT NULL,
	`target_type` text NOT NULL,
	`target_id` text NOT NULL,
	`metadata` text,
	`occurred_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_goals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`target_amount` text,
	`target_date` text,
	`priority` integer DEFAULT 3 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `user_goals_user_id_idx` ON `user_goals` (`user_id`);--> statement-breakpoint
CREATE TABLE `user_memories` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`category` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_memories_user_category_key_idx` ON `user_memories` (`user_id`,`category`,`key`);--> statement-breakpoint
CREATE TABLE `user_memory_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`investment_preferences` text,
	`topic_interests` text,
	`risk_attitude` text,
	`communication_style` text,
	`literacy_level` text DEFAULT 'intermediate',
	`event_count` text DEFAULT '0' NOT NULL,
	`last_aggregated_at` text DEFAULT (datetime('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_memory_profiles_user_id_unique` ON `user_memory_profiles` (`user_id`);--> statement-breakpoint
CREATE TABLE `user_preference_vectors` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`risk_tolerance` text DEFAULT '0.5' NOT NULL,
	`preferred_sectors` text,
	`preferred_asset_types` text,
	`time_horizon` text DEFAULT 'medium',
	`engagement_profile` text,
	`vector_data` text,
	`computed_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_preference_vectors_user_id_unique` ON `user_preference_vectors` (`user_id`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`theme` text DEFAULT 'auto' NOT NULL,
	`language` text DEFAULT 'en' NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`timezone` text DEFAULT 'America/New_York' NOT NULL,
	`notifications_enabled` text DEFAULT '{"execution":true,"task":true,"market":true,"portfolio":true,"system":true}' NOT NULL,
	`trading_defaults` text DEFAULT '{"order_type":"market","time_in_force":"day","confirm_before_execute":true}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_settings_user_id_unique` ON `user_settings` (`user_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`display_name` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`onboarding_status` text DEFAULT 'pending' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_idx` ON `users` (`email`);