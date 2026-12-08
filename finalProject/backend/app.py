import json
from pathlib import Path

from flask import Flask, jsonify, render_template, request
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

import ai_service

APP_ROOT = Path(__file__).resolve().parent.parent

app = Flask(__name__)
app.template_folder = str(APP_ROOT / "frontend" / "templates")
app.static_folder = str(APP_ROOT / "frontend" / "static")
app.config["SQLALCHEMY_DATABASE_URI"] = (
    f"sqlite:///{(Path(app.instance_path) / 'portfolio.db').as_posix()}"
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)
SEED_FILE = Path(__file__).resolve().parent / "rhythms_seed.json"


class Rhythm(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(120), nullable=False, unique=True)
    ref = db.Column(db.String(120), nullable=False, unique=True)
    difficuly = db.Column("difficulty", db.String(120), nullable=False)
    beats = db.Column(db.JSON, nullable=False, default=[0.5])
    analysis = db.Column(db.Text, nullable=True)

    @property
    def difficulty(self):
        return self.difficuly

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "ref": self.ref,
            "difficulty": self.difficulty,
            "beats": self.beats,
            "analysis": self.analysis,
        }


def init_seed_data():
    if db.session.query(Rhythm).count() != 0:
        return

    with SEED_FILE.open(encoding="utf-8") as seed_file:
        seed_rhythms = json.load(seed_file)

    for rhythm in seed_rhythms:
        db.session.add(
            Rhythm(
                id=rhythm["id"],
                title=rhythm["title"],
                ref=rhythm["ref"],
                difficuly=rhythm["difficulty"],
                beats=rhythm["beats"],
            )
        )

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise


with app.app_context():
    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    db.create_all()
    rhythm_columns = {
        column["name"] for column in inspect(db.engine).get_columns("rhythm")
    }
    if "analysis" not in rhythm_columns:
        with db.engine.begin() as connection:
            connection.execute(text("ALTER TABLE rhythm ADD COLUMN analysis TEXT"))
    init_seed_data()


@app.get("/")
def index():
    rhythms = db.session.execute(db.select(Rhythm).order_by(Rhythm.id)).scalars().all()
    return render_template("index.html", rhythms=rhythms)


@app.get("/api/rhythm")
@app.get("/api/rhythms")
def get_rhythms():
    rhythms = db.session.execute(db.select(Rhythm).order_by(Rhythm.id)).scalars().all()
    return jsonify([rhythm.to_dict() for rhythm in rhythms]), 200


@app.post("/api/ai/counting")
def count_rhythm():
    payload = request.get_json(silent=True)
    rhythm_id = payload.get("rhythm_id") if isinstance(payload, dict) else None
    if isinstance(rhythm_id, bool) or not isinstance(rhythm_id, int):
        return jsonify({"error": "A valid rhythm_id is required."}), 400

    rhythm = db.session.get(Rhythm, rhythm_id)
    if rhythm is None:
        return jsonify({"error": "Rhythm not found."}), 404

    static_root = Path(app.static_folder).resolve()
    image_path = (static_root / rhythm.ref).resolve()
    try:
        image_path.relative_to(static_root)
    except ValueError:
        return jsonify({"error": "The rhythm image reference is invalid."}), 400

    try:
        image_data = image_path.read_bytes()
    except OSError:
        return jsonify({"error": "The rhythm image is unavailable."}), 404

    try:
        result = ai_service.analyze_rhythm_counting(
            rhythm.title, rhythm.beats, image_data
        )
    except ai_service.ModelRefusalError:
        return jsonify(
            {"error": "The AI could not provide counting help for this rhythm."}
        ), 422
    except ai_service.ProviderUnavailableError:
        return jsonify({"error": "The AI service is temporarily unavailable."}), 503

    rhythm.analysis = result.summary
    try:
        db.session.commit()
    except SQLAlchemyError:
        db.session.rollback()
        return jsonify({"error": "Could not save the rhythm analysis."}), 400

    return jsonify({"rhythm_id": rhythm.id, "analysis": rhythm.analysis}), 201


if __name__ == "__main__":
    app.run(debug=True)
