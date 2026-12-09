# Sprint 3 Report: RYTM

## Project Recap & AI Feature

RYTM is a browser-based rhythm practice tool for beginner musicians. Flask
loads rhythm records from a SQLite database and renders them as selectable
cards. Users can practice a rhythm with a metronome and keyboard input, or ask
AI for a concise explanation of how to count the rhythm shown on screen.

The **Help Me** feature sends the selected rhythm's ID to the backend. The
backend retrieves the rhythm's image and beat timings, then makes one
structured OpenAI request to generate beginner-friendly counting guidance.
Users can review the suggestion, save or reject it, and request a different
version. Saved guidance is stored with its rhythm and appears again when the
user asks for help.

## API Surface

| Endpoint | Verb | Purpose | Successful response |
| --- | --- | --- | --- |
| `/api/ai/counting` | `POST` | Generate or regenerate guidance, or cancel a draft | `201 Created` for a new draft; `200 OK` for regeneration or cancellation |
| `/api/ai/counting/approve` | `POST` | Save or reject reviewed guidance | `201 Created` when saved; `200 OK` when rejected |

Generate a draft by sending:

```json
{
  "action": "generate",
  "rhythm_id": 1
}
```

The response contains a `session_id`, the `rhythm_id`, the `analysis` text,
and an `is_saved` flag. The browser uses that session ID to submit a decision.
For example, saving a reviewed draft uses:

```json
{
  "session_id": "returned-session-id",
  "decision": "save"
}
```

The same AI endpoint supports `regenerate` and `cancel` actions. Each
generation or regeneration makes one structured model request; regeneration
uses the existing rhythm context and is initiated by the user, not by an
autonomous loop. The approval endpoint validates the session and writes the
confirmed analysis to the rhythm record. A rejected, unsaved draft is discarded
without changing the database.

The existing read endpoints remain available:

| Endpoint | Verb | Purpose |
| --- | --- | --- |
| `/` | `GET` | Render the rhythm library and practice interface |
| `/api/rhythm` | `GET` | Return the rhythm records as JSON |
| `/api/rhythms` | `GET` | Alias for `/api/rhythm` |

## Prompt & Schema Design

The AI service sends the rhythm title, the note-to-note durations at 120 BPM,
and the selected rhythm image to the model. The exact system prompt is:

> Help a beginner musician count the displayed rhythm. Use the notation in the
> image and the provided note-to-note durations at 120 BPM. Give a brief,
> practical summary of how to count it aloud, without guessing a time signature
> that cannot be read from the notation. The summary should reference note
> spacings rather than the literal amount of time between notes.

The response is parsed using OpenAI structured outputs and the
`RhythmCountingAnalysis` Pydantic model:

| Field | Type | Validation |
| --- | --- | --- |
| `summary` | `str` | Required; trimmed and rejected if blank |

The model is `gpt-4o-mini`, with temperature `0.1`. The Pydantic model validates
the parsed response before the application displays or saves it. The model
prompt also directs the AI not to guess a time signature when the notation is
unclear. Rhythm data and image references come from the backend database rather
than from client-supplied paths.

## How to Run & Test

1. Clone the repository and move into the project directory:
   ```bash
   git clone https://github.com/finNaughton/ssw215-finNaughton.git
   cd ssw215-finNaughton/finalProject
   ```
2. Create a local `.env` file by copying `.env.example`, then add an API key:
   ```text
   OPENAI_API_KEY=your-key-here
   ```
   Keep `.env` local; it is ignored by Git. The repository's `.env.example`
   documents the required variable without containing a real key.
3. Install the backend dependencies and start the application:
   ```bash
   cd backend
   python -m pip install -r requirements.txt
   python app.py
   ```
4. Open `http://127.0.0.1:5000/`, select **Practice Rhythm**, and choose a
   rhythm card.
5. In the practice panel, select **Help Me**. Wait for the analysis, read the
   suggested counting guidance, then select **Save**, **Reject**, or
   **Regenerate**.
6. To check persistence, save the suggestion, close and reopen that rhythm,
   then select **Help Me** again. The saved guidance should be returned without
   another AI generation. Rejecting a new unsaved suggestion should leave the
   saved record unchanged.
7. Check the existing JSON API at
   `http://127.0.0.1:5000/api/rhythms`.

The AI endpoint returns clear error responses for a malformed request (`400`),
an unknown rhythm or draft (`404`), a model refusal (`422`), an unavailable AI
service (`503`), or malformed structured output (`502`).

## AI Usage Log & Reflection

GitHub Copilot was used to help develop the feature and connect the backend AI
workflow to the existing practice interface. The feature uses the rhythm
already selected by the user rather than asking AI to invent a new one. The
model receives both the image and the stored timing data, and its response is
parsed into a Pydantic model before it can be shown or saved. The prompt asks
the model not to guess at notation details it cannot read. Provider failures,
refusals, and malformed responses are handled separately so the interface can
show an error instead of presenting an invalid explanation as successful.

This feature adds a probabilistic component to an otherwise deterministic
practice workflow. Pydantic validation, a focused prompt, backend-side rhythm
lookup, and explicit review before persistence help keep the AI output within
the application's expected shape and workflow. Saving requires an explicit
user decision; rejecting an unsaved draft does not persist it. The generation
request is a single structured completion, while regeneration is a separate,
explicit user action rather than an autonomous retry or agent loop.
