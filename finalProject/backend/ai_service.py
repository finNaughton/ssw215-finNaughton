import base64
import os
import uuid
from pathlib import Path

from dotenv import load_dotenv
from openai import (
    APIError,
    APIResponseValidationError,
    ContentFilterFinishReasonError,
    LengthFinishReasonError,
    OpenAI,
)
from pydantic import BaseModel, ValidationError, field_validator

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
api_key = os.getenv("OPENAI_API_KEY")
client = OpenAI(api_key=api_key) if api_key else None


class RhythmCountingAnalysis(BaseModel):
    summary: str

    @field_validator("summary")
    @classmethod
    def summary_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("The analysis summary must not be blank.")
        return value


class ModelRefusalError(Exception):
    pass


class ProviderUnavailableError(Exception):
    pass


class MalformedResponseError(Exception):
    pass


class DraftNotFoundError(Exception):
    pass


counting_drafts: dict[str, dict] = {}


def _initial_counting_history(
    title: str, beats: list[float], image_data: bytes
) -> list[dict]:
    return [
        {
            "role": "system",
            "content": (
                "Help a beginner musician count the displayed rhythm. "
                "Use the notation in the image and the provided note-to-note "
                "durations at 120 BPM. Give a brief, practical summary of how "
                "to count it aloud, without guessing a time signature that "
                "cannot be read from the notation. The summary should reference"
                "note spacings rather than the literal amount of time between notes."
            ),
        },
        {
            "role": "user",
            "content": [
                {
                    "type": "text",
                    "text": (
                        f"Rhythm: {title}. Successive note durations in seconds "
                        f"at 120 BPM: {beats}."
                    ),
                },
                {
                    "type": "image_url",
                    "image_url": {
                        "url": (
                            "data:image/png;base64,"
                            f"{base64.b64encode(image_data).decode('ascii')}"
                        ),
                        "detail": "low",
                    },
                },
            ],
        },
    ]


def load_saved_counting_draft(
    rhythm_id: int,
    title: str,
    beats: list[float],
    image_data: bytes,
    summary: str,
) -> tuple[str, RhythmCountingAnalysis]:
    try:
        analysis = RhythmCountingAnalysis(summary=summary)
    except ValidationError as error:
        raise MalformedResponseError from error

    session_id = str(uuid.uuid4())
    history = _initial_counting_history(title, beats, image_data)
    history.append({"role": "assistant", "content": analysis.model_dump_json()})
    counting_drafts[session_id] = {
        "rhythm_id": rhythm_id,
        "draft": analysis,
        "history": history,
        "is_saved": True,
    }
    return session_id, analysis


def generate_counting_draft(
    rhythm_id: int,
    title: str,
    beats: list[float],
    image_data: bytes,
    session_id: str | None = None,
) -> tuple[str, RhythmCountingAnalysis]:
    if client is None:
        raise ProviderUnavailableError

    if session_id is None:
        session_id = str(uuid.uuid4())
        history = _initial_counting_history(title, beats, image_data)
    else:
        session = counting_drafts.get(session_id)
        if session is None or session["rhythm_id"] != rhythm_id:
            raise DraftNotFoundError
        history = list(session["history"])
        history.append(
            {
                "role": "user",
                "content": (
                    "Regenerate the counting guidance with a different concise "
                    "explanation, using the same rhythm notation."
                ),
            }
        )

    try:
        response = client.beta.chat.completions.parse(
            model="gpt-4o-mini",
            messages=history,
            response_format=RhythmCountingAnalysis,
            temperature=0.1,
        )
    except APIResponseValidationError as error:
        raise MalformedResponseError from error
    except LengthFinishReasonError as error:
        raise MalformedResponseError from error
    except ContentFilterFinishReasonError as error:
        raise ModelRefusalError from error
    except APIError as error:
        raise ProviderUnavailableError from error
    except ValidationError as error:
        raise MalformedResponseError from error

    choices = getattr(response, "choices", None)
    if not choices:
        raise MalformedResponseError
    message = getattr(choices[0], "message", None)
    if message is None:
        raise MalformedResponseError
    if getattr(message, "refusal", None):
        raise ModelRefusalError
    parsed = getattr(message, "parsed", None)
    if parsed is None:
        raise MalformedResponseError

    try:
        analysis = RhythmCountingAnalysis.model_validate(parsed)
    except (ValidationError, TypeError) as error:
        raise MalformedResponseError from error

    history.append(
        {"role": "assistant", "content": analysis.model_dump_json()}
    )
    counting_drafts[session_id] = {
        "rhythm_id": rhythm_id,
        "draft": analysis,
        "history": history,
        "is_saved": False,
    }
    return session_id, analysis


def get_counting_draft(session_id: str) -> dict | None:
    return counting_drafts.get(session_id)


def discard_counting_draft(session_id: str) -> None:
    counting_drafts.pop(session_id, None)
