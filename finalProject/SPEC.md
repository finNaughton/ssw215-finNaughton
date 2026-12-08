# SPEC: Developer Portfolio Welcome Page
## 1. Purpose & Scope
- A website designed to help people practice sight reading music rhythm.
- Non-Goals: no multi-page routing; no backend; no contact forms.

## 2. Invariants & Negative Constraints
- All styling MUST reside in `./style.css` (no inline style="..." attributes).
- The page MUST NOT load external CSS frameworks or CDNs (no Bootstrap, no Tailwind).
- The layout MUST collapse into a single vertical column on screens narrower than 768px.
- style.css MUST begin with the universal reset: `*, *::before, *::after { box-sizing: border-box; }`.
- Spacing and font sizes MUST use rem. px MAY be used only for borders.
- Styling MUST use class selectors. ID selectors MUST NOT be used for styling.
- All rhythm data MUST live in a Python list of dictionaries named rhythms_db in app.py. templates/index.html MUST NOT contain any hardcoded rhythms.
- templates/index.html MUST render one card per rhythm with a {% for %} loop.
- style.css and app.js MUST be linked with url_for('static', filename=...), never with a plain relative path.
- No Jinja syntax ({{ }} or {% %}) may appear in static/app.js. External script files are never processed by Flask.
- app.py MUST create the application with app = Flask(__name__), and MUST end with a block that runs it with debug=True when the file is executed directly.
- rhythms.json MUST be the only source of rhythm data. app.py MUST NOT contain a hardcoded list of rhythms.
- The path to rhythms.json MUST be built from the location of app.py, not from a bare relative path.
- Every route that changes a rhythm MUST write the whole list back to rhythms.json before it returns a response.
- rhythms.json MUST be written with json.dump(..., indent=2) so it stays readable in a diff.
- All rhythm data MUST live in a SQLite database managed by Flask-SQLAlchemy. app.py MUST NOT read or write rhythms_seed.json at runtime, except when seeding an empty database.
- The Rhythm model MUST declare id as the primary key, title, ref, and difficuly as db.String(120) with nullable=False and unique=True, and beats as db.Column of db.Integer with default=[0.5]
- The database MUST be created by db.create_all() inside an app.app_context() block when the server starts.
- init_seed_data() MUST insert the rhythms from rhythms_seed.json only when the rhythms table is empty, so restarting the server never duplicates rows.
- Any commit the database refuses MUST be followed by db.session.rollback(), and the route MUST return 400 with a JSON error rather than crashing.
- Exactly one interactive AI focused endpoint, where the user can chat with a bot who can give assistance with how to count presented rhythms based on the image on screen
- The API key MUST be read from the environment with os.getenv("OPENAI_API_KEY"). It MUST
NOT appear in any file that Git tracks.
- All contact with the AI provider MUST live in a new file, ai_service.py, beside app.py.
app.py MUST NOT import the openai package.
- The OpenAI client MUST be created once, when ai_service.py is first imported, and
reused — not created inside a route or on every request.
- The extraction MUST use a Pydantic model as the response format, so that the provider
enforces the shape of the answer. The code MUST NOT inspect the model's reply with
split(), a regular expression, or json.loads().
- The request MUST use temperature 0.1 or lower.
- GITHUB_TOKEN MUST be read from the environment with os.getenv. Like the API key, it
MUST NOT appear in any file that Git tracks.
- All GitHub network access MUST live in a new file, github_service.py, beside app.py.
That file MUST NOT import openai.
- All contact with the AI provider MUST stay in ai_service.py. That file MUST NOT import
requests, and MUST NOT know where the text it is given came from.
- app.py MUST NOT import openai and MUST NOT import requests.
- The README text MUST be cut to at most 4000 characters before it is sent to the
provider.
- A draft MUST NOT be written to the database until the user approves it. The approve
route MUST be the only route that writes to the database, and it MUST NOT call the
provider.
- The in-progress draft and the full message history MUST be held in a module-level
dictionary in ai_service.py, keyed by a session id generated with uuid.uuid4().
- If the AI service times out, rate-limits, or returns malformed text, the exception must be caught and return an appropriate HTTP error code and error message.
- User MUST be given the option to cancel, regenerate, or approve a generated AI output before it is saved in the database
- When selecting 'Help Me' on a rhythm that has a saved analysis already, the saved analysis MUST be displayed and give the user the option to once again reject, save, or regenerate.

## 3. UI Content & Interface Contract
- Hero header: The website title (RYTM)
- Action Buttons: A set of 3 buttons which all open respective UI menus: Practice Rhythm, How to Use, and Credits
- Practice Rhythm takes user to a new section where they are displayed a random rhythm that they must click in time with. However, for the time being the opened menu should just display "Rhythms Coming Soon"
- How to use should give a brief overview of how to use the Practice Rhythms section. The steps should generally follow this guideline: The user will first be presented a random rhythm, they will then be able to view it over before clicking the "practice" button, then the user will hear 4 metronome clicks to get them in time with the rhythm, and finally the user will be able to press any button on their keyboard to be used as an input to click in time with the given rhythm.
- Credits should give credit to Fintan Naughton and link my GitHub: (https://github.com/finNaughton) MUST open in a new tab
- Github link must appear under the credits button
(target="_blank").
- Credits should also properly credit AI tools used in developing the site
- The page background MUST be white
- The page header MUST be black
- The action buttons should be black with white text
- The page MUST use semantic landmarks: one <header>, one <nav>, one <main>, one
<footer>, and each content group inside its own <section> with a heading.
- There MUST be exactly one <h1>, and heading levels MUST NOT skip (h1 then h2 then h3).
- The action buttons MUST have four visually distinct states: :hover, :focus-
visible, :active, and :disabled.
- All four state rules MUST live in style.css.
- Each rhythm in rhythms_db MUST have the keys: id (an integer), ref (a string with the file path to the rhythm image stored in frontend/static/assets/rhythms), and difficulty (easy, medium, hard)
- Each rendered card MUST carry the attribute data-rhythm-id holding that rhythm's id.
- Visiting http://127.0.0.1:5000/ MUST serve the page, with one card per entry in
rhythms_db.
- app.py MUST read rhythms.json and pass the resulting list to the template, so the page
shows whatever the file currently contains.
- objects in the "Choose a rhythm" section of a page MUST be able to be clicked on to open it in the practice UI.
- The practice UI opens a window on the current page and MUST NOT open a new page
- The practice UI contains an image of the rhythm with an action button underneath saying "Practice"
- items in rhythms.json MUST include a field for "beats", which is a list that stores the time in seconds between each set of beats at a bpm of 120.
- Pressing the "Practice" button plays 4 metronome clicks at 120bpm and then starts the practice, where the user must input using any button on their keyboard in time with the metronome clicks, based on the "beats" fields in rhythms.json. There should be a tolorance of about + or - .1 seconds.
- After each note, above the image of the rhythm MAY display either early, on time, late, or missed 
- There is a small "X" button in the top right corner of the practice section to close it
- Metronome clicks MUST continue throughout the round of practice, and MUST end once the final note occurs or the practice section is clicked out of
- The page MUST still be rendered by Jinja from templates/index.html, with the rhythm list coming from a database query.
- GET /api/rhythm MUST return every rhythm as a JSON array with status code 200, built
from each rhythm's to_dict() method.
- MUST NOT have 'rhythms coming soon' in practice rhythms menu anymore
- When in rhythm practice, MUST have an interactable button with text 'Help Me'.
- POST /api/ai/counting MUST accept a JSON body with the rhythm-id sent by the browser for the AI to analyze
- The extraction MUST produce a brief summary instructing the user how to calculate the analyzed rhythm.
- The analysis MUST be stored in the same table as the rhythms
- A successful smart create MUST return the analysis as JSON with status code 201.
- If the model refuses the request, the route MUST return 422. If the provider cannot be
reached, the route MUST return 503.

## 4. Acceptance Checklist
- [X] Appropriate JSON error codes for AI failures
- [X] Accept, Reject, and Regenerate options for AI response saving
- [ ]

## 5. Audit Protocol
- Inspect the generated code line by line with `git diff --staged` before committing.