# RYTM — Final Project Report

## 1. Project Overview & Repository Link

**RYTM** is a rhythm-practice application for beginner musicians. It helps learners bridge the gap between reading musical notation and performing it in time by pairing rhythm images with a steady metronome, keyboard input, and immediate timing feedback. Learners can also request concise AI counting guidance for a rhythm, review it, and choose whether to save it.

**Repository:** [github.com/finNaughton/ssw215-finNaughton](https://github.com/finNaughton/ssw215-finNaughton)

## 2. System Architecture & Tech Stack

```text
Browser (HTML / CSS / JavaScript; async fetch)
        ↕
Flask REST API (validation, practice data, AI workflow)
   ↙                         ↘
SQLite via Flask-SQLAlchemy   AI service (OpenAI structured output)
                               Pydantic: { summary: str }
```

The `rhythm` table stores each rhythm's ID, title, image reference, difficulty, beat intervals, and optional saved analysis. Flask seeds the database from `backend/rhythms_seed.json` only when the table is empty. The AI service looks up the selected rhythm on the server, sends its notation and timing context to the model, and validates the response with a Pydantic schema before returning it. The API key is read from the local `OPENAI_API_KEY` environment variable; `.env` is excluded by `.gitignore` and is not used by client-side code.

## 3. Key Features & API Summary

- Browse a library of 42 rhythms (35 easy, 7 medium) and select one to practice.
- Follow a four-click count-in at 120 BPM, tap along using the keyboard, and receive early/on-time/late/missed feedback.
- Request, regenerate, cancel, save, or reject AI-generated counting guidance. Drafts are reviewed before saving; approved guidance is stored with its rhythm.

| Method and endpoint | Purpose | Successful response |
| --- | --- | --- |
| `GET /` | Render the rhythm practice application. | `200` HTML |
| `GET /api/rhythm` and `GET /api/rhythms` | Return the rhythm library as JSON (`/api/rhythms` is an alias). | `200` JSON |
| `POST /api/ai/counting` | Generate/regenerate a draft or cancel it. | `201` new draft; `200` regenerate/cancel |
| `POST /api/ai/counting/approve` | Save or reject a reviewed draft. | `201` saved; `200` rejected |

AI workflow errors are returned explicitly: invalid input `400`, missing rhythm/draft `404`, model refusal `422`, malformed model output `502`, and unavailable provider `503`.

## 4. How to Run Locally

From the repository root in Windows PowerShell:

1. Create and activate a virtual environment, then install dependencies:
   ```powershell
   cd finalProject
   py -m venv venv
   .\venv\Scripts\Activate.ps1
   py -m pip install -r backend\requirements.txt
   ```
2. Create `finalProject\.env` from `.env.example` and add your own key:
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `OPENAI_API_KEY` in `.env`. Keep this local; do not commit it.
3. Start the application:
   ```powershell
   py backend\app.py
   ```
   On startup, the app creates the SQLite database and seeds it if it is empty.
4. Visit `http://127.0.0.1:5000/` in a browser. The JSON library is available at `http://127.0.0.1:5000/api/rhythms`.

## 5. AI-Assisted Engineering Reflection

GitHub Copilot accelerated frontend scaffolding, connecting the Flask/SQLite backend, and implementing the structured AI workflow. Reviewing generated changes against the specification and manually running the application caught several concrete issues: a seed-file path that could depend on the working directory, the risk of inserting duplicate seed records after restart, missing transaction rollback after a failed database commit, and inconsistent API response shapes. The most difficult issue encountered was problems regarding the interactive element of the rhythm game; the metronome would click out of time, the input timings were off, or the game would not run long enough. These problems were handled by manually reviewing and editing the AI written code to analyze the problems present. Other issues were addressed by resolving paths from the application file, seeding only an empty table, rolling back failed commits, and returning rhythm records through a consistent serializer.

The first sprint was primarily an interactive frontend prototype. The final project grew beyond that starting point by adding a Flask REST API, persistent SQLite storage, a full keyboard-and-metronome practice flow, and a user-controlled single-turn AI feature. The main lesson was that generated code still requires careful human review of data lifecycle, error handling, and persistence behavior.
