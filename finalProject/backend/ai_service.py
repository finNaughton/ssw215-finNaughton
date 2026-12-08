import base64
import os
from pathlib import Path

from dotenv import load_dotenv
from openai import APIError, OpenAI
from pydantic import BaseModel

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
api_key = os.getenv("OPENAI_API_KEY")
client = OpenAI(api_key=api_key) if api_key else None


class RhythmCountingAnalysis(BaseModel):
    summary: str


class ModelRefusalError(Exception):
    pass


class ProviderUnavailableError(Exception):
    pass


def analyze_rhythm_counting(
    title: str, beats: list[float], image_data: bytes
) -> RhythmCountingAnalysis:
    if client is None:
        raise ProviderUnavailableError

    image = base64.b64encode(image_data).decode("ascii")
    try:
        response = client.beta.chat.completions.parse(
            model="gpt-4o-mini",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Help a beginner musician count the displayed rhythm. "
                        "Use the notation in the image and the provided note-to-note "
                        "durations at 120 BPM. Give a brief, practical summary of how "
                        "to count it aloud, without guessing a time signature that "
                        "cannot be read from the notation."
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
                                "url": f"data:image/png;base64,{image}",
                                "detail": "low",
                            },
                        },
                    ],
                },
            ],
            response_format=RhythmCountingAnalysis,
            temperature=0.1,
        )
    except APIError as error:
        raise ProviderUnavailableError from error

    message = response.choices[0].message
    if message.refusal or message.parsed is None:
        raise ModelRefusalError
    return message.parsed
