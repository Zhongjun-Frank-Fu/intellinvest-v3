"""
Orchestrator Client — HTTP adapter for calling the IntelliInvest API.

Handles authentication, rate limiting, and response parsing.
"""
import os
import time
import requests
from typing import Optional


class OrchestratorClient:
    """HTTP client for the IntelliInvest chat API."""

    def __init__(
        self,
        base_url: str = "",
        email: str = "",
        password: str = "",
        max_concurrent: int = 5,
    ):
        self.base_url = base_url or os.getenv("INTELLINVEST_API_URL", "http://localhost:3001")
        self.email = email or os.getenv("INTELLINVEST_TEST_EMAIL", "eval@test.com")
        self.password = password or os.getenv("INTELLINVEST_TEST_PASSWORD", "EvalTestPassword1234!")
        self.session = requests.Session()
        self.max_concurrent = max_concurrent
        self._authenticated = False
        self._request_count = 0
        self._total_tokens = 0

    def authenticate(self) -> bool:
        """Login or register to get auth cookies."""
        # Try login first
        r = self.session.post(
            f"{self.base_url}/v3/identity/login",
            json={"email": self.email, "password": self.password},
        )
        if r.json().get("success"):
            self._authenticated = True
            return True

        # Try register
        r = self.session.post(
            f"{self.base_url}/v3/identity/register",
            json={"email": self.email, "password": self.password, "display_name": "Eval Runner"},
        )
        if r.json().get("success"):
            self._authenticated = True
            return True

        return False

    def chat(
        self,
        message: str,
        conversation_id: Optional[str] = None,
        setup_state: Optional[dict] = None,
        timeout: int = 30,
    ) -> dict:
        """Send a chat message and return the full response data."""
        if not self._authenticated:
            self.authenticate()

        body: dict = {"message": message}
        if conversation_id:
            body["conversation_id"] = conversation_id
        if setup_state:
            body["_setup_state"] = setup_state

        r = self.session.post(
            f"{self.base_url}/v3/chat",
            json=body,
            timeout=timeout,
        )
        self._request_count += 1

        data = r.json()
        if data.get("success") and data.get("data", {}).get("usage"):
            usage = data["data"]["usage"]
            self._total_tokens += usage.get("total_tokens", 0)

        return data

    def system_entry(
        self,
        intent: str,
        params: Optional[dict] = None,
        conversation_id: Optional[str] = None,
    ) -> dict:
        """Send a system entry (zero AI tokens)."""
        if not self._authenticated:
            self.authenticate()

        body: dict = {"intent": intent, "params": params or {}}
        if conversation_id:
            body["conversation_id"] = conversation_id

        r = self.session.post(
            f"{self.base_url}/v3/chat/system-entry",
            json=body,
            timeout=10,
        )
        self._request_count += 1
        return r.json()

    def health_check(self) -> bool:
        """Check if the API is running."""
        try:
            r = self.session.get(f"{self.base_url}/v3/health", timeout=5)
            return r.json().get("success", False)
        except Exception:
            return False

    @property
    def stats(self) -> dict:
        return {
            "requests": self._request_count,
            "total_tokens": self._total_tokens,
        }
