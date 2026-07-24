from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    openai_api_key: str = ""
    redis_url: str = "redis://localhost:6379/0"
    database_url: str = "postgresql://recruitbot:recruitbot@localhost:5432/recruitbot"
    aws_endpoint_url: str = "http://localhost:4566"
    aws_access_key_id: str = "test"
    aws_secret_access_key: str = "test"
    aws_region: str = "us-east-1"
    sqs_score_queue_url: str = "http://localhost:4566/000000000000/recruitbot-score"
    cors_origins: str = "http://localhost:3000"
    rate_limit_per_minute: int = 30
    mock_llm: bool = True
    recruiter_api_key: str = "dev-recruiter-key"
    invite_ttl_seconds: int = 60 * 60 * 24 * 7

    @property
    def use_mock(self) -> bool:
        return self.mock_llm or not self.openai_api_key


settings = Settings()
