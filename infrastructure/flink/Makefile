# P04: Flink Cluster Management
# Usage: make flink-up, make flink-deploy-job JOB=intent-analytics, etc.

FLINK_COMPOSE := infrastructure/flink/docker-compose.flink.yml
FLINK_JM_URL := http://localhost:8081
FLINK_SQL_DIR := packages/streaming/src/flink

.PHONY: flink-up flink-down flink-status flink-ui flink-deploy-job flink-cancel-job flink-list-jobs flink-deploy-all

# ── Cluster lifecycle ──

flink-up:
	docker compose -f $(FLINK_COMPOSE) up -d
	@echo "Flink Dashboard: $(FLINK_JM_URL)"

flink-down:
	docker compose -f $(FLINK_COMPOSE) down

flink-status:
	@curl -s $(FLINK_JM_URL)/v1/overview | jq '.'

flink-ui:
	@echo "Opening Flink Dashboard..."
	@start $(FLINK_JM_URL) 2>/dev/null || open $(FLINK_JM_URL) 2>/dev/null || xdg-open $(FLINK_JM_URL)

# ── Job management ──

# Deploy a single SQL job: make flink-deploy-job JOB=intent-analytics
flink-deploy-job:
ifndef JOB
	$(error JOB is required. Usage: make flink-deploy-job JOB=intent-analytics)
endif
	@echo "Deploying Flink job: $(JOB)"
	docker exec intellinvest-flink-jm /opt/flink/bin/sql-client.sh -f /opt/flink/sql/$(JOB).sql

# Deploy all 5 analytics jobs
flink-deploy-all:
	@echo "Deploying all Flink SQL jobs..."
	@for job in intent-analytics session-quality user-profile-aggregation risk-detection card-usage-analytics; do \
		echo "  -> $$job"; \
		docker exec intellinvest-flink-jm /opt/flink/bin/sql-client.sh -f /opt/flink/sql/$$job.sql || true; \
	done
	@echo "Done. Check status: make flink-list-jobs"

flink-list-jobs:
	@curl -s $(FLINK_JM_URL)/v1/jobs | jq '.jobs[] | {id, status: .status}'

# Cancel a job by ID: make flink-cancel-job JOB_ID=abc123
flink-cancel-job:
ifndef JOB_ID
	$(error JOB_ID is required. Usage: make flink-cancel-job JOB_ID=abc123)
endif
	curl -X PATCH $(FLINK_JM_URL)/v1/jobs/$(JOB_ID)?mode=cancel

# ── Checkpoint management ──

flink-checkpoint-status:
ifndef JOB_ID
	$(error JOB_ID is required)
endif
	@curl -s $(FLINK_JM_URL)/v1/jobs/$(JOB_ID)/checkpoints | jq '.latest'

flink-savepoint:
ifndef JOB_ID
	$(error JOB_ID is required)
endif
	curl -X POST $(FLINK_JM_URL)/v1/jobs/$(JOB_ID)/savepoints \
		-H "Content-Type: application/json" \
		-d '{"cancel-job": false}'
