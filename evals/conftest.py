"""
Shared pytest/DeepEval fixtures for IntelliInvest evaluation framework.
"""
import os
import json
import pytest
from pathlib import Path
from dotenv import load_dotenv

# Load environment
load_dotenv(Path(__file__).parent / ".env")

DATASETS_DIR = Path(__file__).parent / "datasets"
API_URL = os.getenv("INTELLINVEST_API_URL", "http://localhost:3001")


@pytest.fixture(scope="session")
def api_url():
    return API_URL


@pytest.fixture(scope="session")
def golden_cases():
    """Load all golden test cases from datasets/chat_respond.json."""
    path = DATASETS_DIR / "chat_respond.json"
    if not path.exists():
        pytest.skip("Golden dataset not found")
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="session")
def multi_turn_scenarios():
    """Load multi-turn scenarios."""
    path = DATASETS_DIR / "multi_turn"
    if not path.exists():
        return []
    scenarios = []
    for f in path.glob("*.json"):
        with open(f, "r", encoding="utf-8") as fh:
            scenarios.extend(json.load(fh))
    return scenarios
