import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
import urllib.error
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from pydantic import BaseModel, EmailStr, Field

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")
DATABASE_PATH = Path(os.getenv("DATABASE_PATH", str(BASE_DIR / "mindbridge.db")))
JWT_SECRET = os.getenv("JWT_SECRET", "development-only-change-me")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
MODERATOR_INVITE_CODE = os.getenv("MODERATOR_INVITE_CODE", "")

app = FastAPI(title="MindBridge API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN, "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@contextmanager
def connect():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database():
    with connect() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                nickname TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'student',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS anonymous_profiles (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                alias TEXT UNIQUE NOT NULL
            );
            CREATE TABLE IF NOT EXISTS mood_entries (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                mood TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                entry_date TEXT NOT NULL,
                UNIQUE(user_id, entry_date)
            );
            CREATE TABLE IF NOT EXISTS journal_entries (
                id INTEGER PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                entry_date TEXT NOT NULL,
                body TEXT NOT NULL CHECK(length(body) <= 700),
                UNIQUE(user_id, entry_date)
            );
            CREATE TABLE IF NOT EXISTS community_posts (
                id INTEGER PRIMARY KEY,
                author TEXT NOT NULL,
                category TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                removed INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS comments (
                id INTEGER PRIMARY KEY,
                post_id INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
                text TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reactions (
                post_id INTEGER PRIMARY KEY REFERENCES community_posts(id) ON DELETE CASCADE,
                count INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY,
                post_id INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
                reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS room_messages (
                id INTEGER PRIMARY KEY,
                room TEXT NOT NULL,
                author TEXT NOT NULL,
                text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                removed INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS room_reports (
                id INTEGER PRIMARY KEY,
                message_id INTEGER NOT NULL REFERENCES room_messages(id) ON DELETE CASCADE,
                reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS wellness_resources (
                id INTEGER PRIMARY KEY,
                title TEXT NOT NULL,
                category TEXT NOT NULL,
                description TEXT NOT NULL,
                published INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS ai_conversation_sessions (
                id INTEGER PRIMARY KEY,
                user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                consented INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )
        if db.execute("SELECT COUNT(*) FROM wellness_resources").fetchone()[0] == 0:
            db.executemany(
                "INSERT INTO wellness_resources(title, category, description) VALUES (?, ?, ?)",
                [
                    ("Box breathing", "Breathing", "A short paced breathing exercise."),
                    ("A softer journal", "Reflection", "Optional private journaling prompts."),
                    ("The mindful break", "Rest", "A screen break with gentle stretching."),
                ],
            )
        if db.execute("SELECT COUNT(*) FROM community_posts").fetchone()[0] == 0:
            db.executemany(
                "INSERT INTO community_posts(author, category, text, created_at) VALUES (?, ?, ?, ?)",
                [
                    ("Student_2841", "Academic Stress", "Finals are coming up and I feel like I have to know everything at once. Trying to take it one chapter at a time today. Anyone else in the same boat?", (datetime.now(timezone.utc)).isoformat()),
                    ("Student_7193", "Loneliness", "I moved to campus this semester and it’s been harder to find my people than I expected. Just sharing in case someone else feels this way too.", (datetime.now(timezone.utc)).isoformat()),
                    ("Student_6052", "Motivation", "A reminder for anyone who needs it: resting is productive, too. Took a proper lunch break for the first time this week and feel a little more human.", (datetime.now(timezone.utc)).isoformat()),
                ],
            )


initialize_database()


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def password_digest(password: str, salt: Optional[bytes] = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310_000)
    return salt.hex() + "$" + digest.hex()


def password_matches(password: str, stored: str) -> bool:
    salt_hex, digest_hex = stored.split("$", 1)
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), 310_000)
    return hmac.compare_digest(actual.hex(), digest_hex)


def encode_token(user_id: int, role: str):
    payload = json.dumps({"sub": user_id, "role": role, "exp": int(time.time()) + 60 * 60 * 24 * 7}, separators=(",", ":")).encode()
    body = base64.urlsafe_b64encode(payload).rstrip(b"=")
    signature = hmac.new(JWT_SECRET.encode(), body, hashlib.sha256).digest()
    return body.decode() + "." + base64.urlsafe_b64encode(signature).rstrip(b"=").decode()


def decode_token(token: str):
    try:
        body, signature = token.split(".", 1)
        expected = hmac.new(JWT_SECRET.encode(), body.encode(), hashlib.sha256).digest()
        supplied = base64.urlsafe_b64decode(signature + "=" * (-len(signature) % 4))
        if not hmac.compare_digest(expected, supplied):
            raise ValueError("Invalid signature")
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if payload["exp"] < time.time():
            raise ValueError("Expired token")
        return payload
    except (ValueError, KeyError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=401, detail="Invalid or expired session.") from error


def current_user(authorization: Optional[str] = Header(default=None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in to access this private feature.")
    token_data = decode_token(authorization[7:])
    with connect() as db:
        user = db.execute("SELECT id, email, nickname, role FROM users WHERE id = ?", (token_data["sub"],)).fetchone()
    if not user:
        raise HTTPException(status_code=401, detail="Account no longer exists.")
    return dict(user)


def moderator(user=Depends(current_user)):
    if user["role"] != "moderator":
        raise HTTPException(status_code=403, detail="Moderator access is required.")
    return user


class AuthInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    nickname: str = Field(default="", max_length=24)
    moderator_invite_code: str = Field(default="", max_length=128)


class MoodInput(BaseModel):
    mood: str = Field(pattern="^(Happy|Calm|Neutral|Stressed|Anxious|Sad|Overwhelmed)$")
    note: str = Field(default="", max_length=700)
    entry_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class PostInput(BaseModel):
    text: str = Field(min_length=1, max_length=900)
    category: str = Field(pattern="^(Academic Stress|Anxiety|Relationships|Loneliness|Motivation|General Support)$")
    author: str = Field(min_length=1, max_length=24)


class CommentInput(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ReportInput(BaseModel):
    reason: str = Field(default="Community member report", max_length=240)


class RoomMessageInput(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    alias: str = Field(default="", max_length=24)


class ResourceInput(BaseModel):
    title: str = Field(min_length=2, max_length=80)
    category: str = Field(min_length=2, max_length=40)
    description: str = Field(min_length=4, max_length=300)
    published: bool = True


class ChatInput(BaseModel):
    messages: list[dict[str, str]] = Field(min_length=1, max_length=30)
    remember: bool = False


CONTACT_PATTERN = re.compile(
    r"(?:\b[\w.+-]+@[\w-]+\.[\w.-]+\b|(?:\+?\d[\d\s().-]{7,}\d)|"
    r"(?:instagram|snapchat|whatsapp|telegram)\s*(?:id|handle|me)?\s*[:@]?\s*[\w.-]+)",
    re.IGNORECASE,
)
CRISIS_PATTERN = re.compile(
    r"\b(kill myself|suicid\w*|self[- ]?harm|hurt myself|end my life|end it all|"
    r"don.t want to live|want to die|can.t go on|immediate danger|not safe)\b",
    re.IGNORECASE,
)
CRISIS_REPLY = (
    "I’m really glad you told me. This sounds urgent, so let’s focus on connecting "
    "you with a real person who can help right now."
)
DEMO_REPLIES = [
    (re.compile(r"exam|stud|deadline", re.I),
     "That pressure can feel really heavy. You don’t have to solve everything at once. "
     "Would it help to choose one tiny task for the next 10 minutes, then take a proper break?"),
    (re.compile(r"anx|panic|stress", re.I),
     "I’m sorry this feels difficult right now. If you like, try placing both feet on the floor "
     "and naming five things you can see. We can take this one moment at a time."),
    (re.compile(r"lonely|alone", re.I),
     "Feeling alone can be hard, and you deserve connection. Is there someone you trust you "
     "could send a simple “thinking of you” message to today?"),
]
DEFAULT_DEMO_REPLY = (
    "Thank you for sharing that with me. It sounds like there’s a lot on your mind. "
    "What feels like the smallest thing that might help in this moment?"
)
ROOM_TOPICS = {"exam-stress", "anxiety", "loneliness", "general-support"}


def reject_contact_details(text: str):
    if CONTACT_PATTERN.search(text):
        raise HTTPException(status_code=422, detail="Please remove contact details before sharing publicly.")


def post_json(payload: dict):
    request = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read())


@app.get("/health")
def health():
    return {"status": "ok", "ai_mode": "gemini" if GEMINI_API_KEY else "demo"}


@app.post("/auth/register")
def register(body: AuthInput):
    nickname = body.nickname.strip() or f"Student_{secrets.randbelow(9000) + 1000}"
    is_moderator = bool(MODERATOR_INVITE_CODE) and hmac.compare_digest(body.moderator_invite_code, MODERATOR_INVITE_CODE)
    role = "moderator" if is_moderator else "student"
    with connect() as db:
        try:
            cursor = db.execute(
                "INSERT INTO users(email, password_hash, nickname, role, created_at) VALUES (?, ?, ?, ?, ?)",
                (body.email.lower(), password_digest(body.password), nickname, role, utc_now()),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="An account with this email already exists.") from error
        user_id = cursor.lastrowid
        alias = f"Student_{secrets.randbelow(9000) + 1000}"
        while db.execute("SELECT 1 FROM anonymous_profiles WHERE alias = ?", (alias,)).fetchone():
            alias = f"Student_{secrets.randbelow(9000) + 1000}"
        db.execute("INSERT INTO anonymous_profiles(user_id, alias) VALUES (?, ?)", (user_id, alias))
    return {"access_token": encode_token(user_id, role), "token_type": "bearer", "nickname": nickname, "public_alias": alias, "role": role}


@app.post("/auth/login")
def login(body: AuthInput):
    with connect() as db:
        user = db.execute(
            """SELECT u.*, a.alias AS public_alias FROM users u
               LEFT JOIN anonymous_profiles a ON a.user_id = u.id WHERE u.email = ?""",
            (body.email.lower(),),
        ).fetchone()
    if not user or not password_matches(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    alias = user["public_alias"]
    if not alias:
        alias = f"Student_{secrets.randbelow(9000) + 1000}"
        with connect() as db:
            db.execute("INSERT OR IGNORE INTO anonymous_profiles(user_id, alias) VALUES (?, ?)", (user["id"], alias))
    return {"access_token": encode_token(user["id"], user["role"]), "token_type": "bearer", "nickname": user["nickname"], "public_alias": alias, "role": user["role"]}


@app.get("/auth/me")
def me(user=Depends(current_user)):
    with connect() as db:
        profile = db.execute("SELECT alias FROM anonymous_profiles WHERE user_id = ?", (user["id"],)).fetchone()
    return {"nickname": user["nickname"], "role": user["role"], "public_alias": profile["alias"] if profile else None}


@app.get("/moods")
def list_moods(user=Depends(current_user)):
    with connect() as db:
        rows = db.execute(
            """SELECT m.mood, COALESCE(j.body, m.note) AS note, m.entry_date
               FROM mood_entries m LEFT JOIN journal_entries j
               ON j.user_id = m.user_id AND j.entry_date = m.entry_date
               WHERE m.user_id = ? ORDER BY m.entry_date DESC LIMIT 90""",
            (user["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/moods")
def save_mood(body: MoodInput, user=Depends(current_user)):
    with connect() as db:
        db.execute(
            """INSERT INTO mood_entries(user_id, mood, note, entry_date) VALUES (?, ?, ?, ?)
               ON CONFLICT(user_id, entry_date) DO UPDATE SET mood=excluded.mood, note=''""",
            (user["id"], body.mood, "", body.entry_date),
        )
        if body.note.strip():
            db.execute(
                """INSERT INTO journal_entries(user_id, entry_date, body) VALUES (?, ?, ?)
                   ON CONFLICT(user_id, entry_date) DO UPDATE SET body=excluded.body""",
                (user["id"], body.entry_date, body.note.strip()),
            )
        else:
            db.execute("DELETE FROM journal_entries WHERE user_id = ? AND entry_date = ?", (user["id"], body.entry_date))
    return {"saved": True, "private": True}


def serialize_post(db, row):
    comments = db.execute("SELECT text FROM comments WHERE post_id = ? ORDER BY id", (row["id"],)).fetchall()
    reactions = db.execute("SELECT count FROM reactions WHERE post_id = ?", (row["id"],)).fetchone()
    created = datetime.fromisoformat(row["created_at"])
    now = datetime.now(timezone.utc)
    delta = max(0, int((now - created).total_seconds() // 60))
    time_label = "Just now" if delta < 1 else f"{delta} min ago" if delta < 60 else f"{delta // 60} hr ago" if delta < 1440 else f"{delta // 1440} days ago"
    return {
        "id": row["id"], "author": row["author"], "category": row["category"],
        "text": row["text"], "time": time_label, "likes": reactions["count"] if reactions else 0,
        "comments": [comment["text"] for comment in comments],
        "reported": bool(db.execute("SELECT 1 FROM reports WHERE post_id = ? AND status = 'open' LIMIT 1", (row["id"],)).fetchone()),
    }


@app.get("/community/posts")
def get_posts(category: Optional[str] = Query(default=None, max_length=32)):
    with connect() as db:
        if category and category != "All stories":
            rows = db.execute("SELECT * FROM community_posts WHERE removed = 0 AND category = ? ORDER BY id DESC", (category,)).fetchall()
        else:
            rows = db.execute("SELECT * FROM community_posts WHERE removed = 0 ORDER BY id DESC").fetchall()
        return [serialize_post(db, row) for row in rows]


@app.get("/moderation/posts")
def get_moderation_posts(_moderator=Depends(moderator)):
    with connect() as db:
        rows = db.execute("SELECT * FROM community_posts WHERE removed = 0 ORDER BY id DESC").fetchall()
        return [serialize_post(db, row) for row in rows]


@app.post("/community/posts")
def create_post(body: PostInput):
    reject_contact_details(body.text)
    alias = body.author if re.fullmatch(r"Student_\d{4}", body.author) else f"Student_{secrets.randbelow(9000) + 1000}"
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO community_posts(author, category, text, created_at) VALUES (?, ?, ?, ?)",
            (alias, body.category, body.text.strip(), utc_now()),
        )
        row = db.execute("SELECT * FROM community_posts WHERE id = ?", (cursor.lastrowid,)).fetchone()
        return serialize_post(db, row)


@app.post("/community/posts/{post_id}/comments")
def add_comment(post_id: int, body: CommentInput):
    reject_contact_details(body.text)
    with connect() as db:
        post = db.execute("SELECT id FROM community_posts WHERE id = ? AND removed = 0", (post_id,)).fetchone()
        if not post:
            raise HTTPException(status_code=404, detail="Post not found.")
        db.execute("INSERT INTO comments(post_id, text, created_at) VALUES (?, ?, ?)", (post_id, body.text.strip(), utc_now()))
    return {"saved": True}


@app.post("/community/posts/{post_id}/react")
def react_to_post(post_id: int):
    with connect() as db:
        if not db.execute("SELECT id FROM community_posts WHERE id = ? AND removed = 0", (post_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Post not found.")
        db.execute("INSERT INTO reactions(post_id, count) VALUES (?, 1) ON CONFLICT(post_id) DO UPDATE SET count = count + 1", (post_id,))
        count = db.execute("SELECT count FROM reactions WHERE post_id = ?", (post_id,)).fetchone()["count"]
    return {"reactions": count}


@app.post("/community/posts/{post_id}/report")
def report_post(post_id: int, body: ReportInput):
    with connect() as db:
        if not db.execute("SELECT id FROM community_posts WHERE id = ? AND removed = 0", (post_id,)).fetchone():
            raise HTTPException(status_code=404, detail="Post not found.")
        db.execute("INSERT INTO reports(post_id, reason, created_at) VALUES (?, ?, ?)", (post_id, body.reason, utc_now()))
    return {"reported": True}


def validate_room(room: str):
    if room not in ROOM_TOPICS:
        raise HTTPException(status_code=404, detail="Listening room not found.")


@app.get("/rooms/{room}/messages")
def get_room_messages(room: str):
    validate_room(room)
    with connect() as db:
        rows = db.execute(
            """SELECT m.id, m.author, m.text, m.created_at,
                      EXISTS(SELECT 1 FROM room_reports r WHERE r.message_id = m.id AND r.status = 'open') AS reported
               FROM room_messages m WHERE m.room = ? AND m.removed = 0 ORDER BY m.id DESC LIMIT 50""",
            (room,),
        ).fetchall()
    return [dict(row) for row in reversed(rows)]


@app.post("/rooms/{room}/messages")
def create_room_message(room: str, body: RoomMessageInput):
    validate_room(room)
    reject_contact_details(body.text)
    alias = body.alias if re.fullmatch(r"Student_\d{4}", body.alias) else f"Student_{secrets.randbelow(9000) + 1000}"
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO room_messages(room, author, text, created_at) VALUES (?, ?, ?, ?)",
            (room, alias, body.text.strip(), utc_now()),
        )
        message = db.execute(
            "SELECT id, author, text, created_at FROM room_messages WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
    return dict(message)


@app.post("/rooms/{room}/messages/{message_id}/report")
def report_room_message(room: str, message_id: int, body: ReportInput):
    validate_room(room)
    with connect() as db:
        if not db.execute("SELECT id FROM room_messages WHERE id = ? AND room = ? AND removed = 0", (message_id, room)).fetchone():
            raise HTTPException(status_code=404, detail="Room message not found.")
        db.execute(
            "INSERT INTO room_reports(message_id, reason, created_at) VALUES (?, ?, ?)",
            (message_id, body.reason, utc_now()),
        )
    return {"reported": True}


@app.get("/moderation/reports")
def get_reports(_moderator=Depends(moderator)):
    with connect() as db:
        rows = db.execute(
            """SELECT p.* FROM community_posts p JOIN reports r ON r.post_id = p.id
               WHERE r.status = 'open' AND p.removed = 0 GROUP BY p.id ORDER BY p.id DESC"""
        ).fetchall()
        return [serialize_post(db, row) for row in rows]


@app.get("/moderation/room-reports")
def get_room_reports(_moderator=Depends(moderator)):
    with connect() as db:
        rows = db.execute(
            """SELECT m.id, m.room, m.author, m.text, m.created_at FROM room_messages m
               JOIN room_reports r ON r.message_id = m.id
               WHERE r.status = 'open' AND m.removed = 0 GROUP BY m.id ORDER BY m.id DESC"""
        ).fetchall()
        return [dict(row) for row in rows]


@app.post("/moderation/room-messages/{message_id}/dismiss")
def dismiss_room_report(message_id: int, _moderator=Depends(moderator)):
    with connect() as db:
        db.execute("UPDATE room_reports SET status = 'dismissed' WHERE message_id = ? AND status = 'open'", (message_id,))
    return {"dismissed": True}


@app.delete("/moderation/room-messages/{message_id}")
def remove_room_message(message_id: int, _moderator=Depends(moderator)):
    with connect() as db:
        cursor = db.execute("UPDATE room_messages SET removed = 1 WHERE id = ?", (message_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Room message not found.")
    return {"removed": True}


@app.post("/moderation/posts/{post_id}/dismiss")
def dismiss_report(post_id: int, _moderator=Depends(moderator)):
    with connect() as db:
        db.execute("UPDATE reports SET status = 'dismissed' WHERE post_id = ? AND status = 'open'", (post_id,))
    return {"dismissed": True}


@app.delete("/moderation/posts/{post_id}")
def remove_post(post_id: int, _moderator=Depends(moderator)):
    with connect() as db:
        cursor = db.execute("UPDATE community_posts SET removed = 1 WHERE id = ?", (post_id,))
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Post not found.")
    return {"removed": True}


@app.get("/moderation/overview")
def moderation_overview(_moderator=Depends(moderator)):
    with connect() as db:
        posts = db.execute("SELECT COUNT(*) FROM community_posts WHERE removed = 0").fetchone()[0]
        reports = db.execute("SELECT COUNT(*) FROM reports WHERE status = 'open'").fetchone()[0]
    return {"public_posts": posts, "open_reports": reports, "private_content_access": False}


@app.get("/resources")
def resources():
    with connect() as db:
        rows = db.execute("SELECT id, title, category, description FROM wellness_resources WHERE published = 1 ORDER BY id").fetchall()
    return [dict(row) for row in rows]


@app.get("/moderation/resources")
def get_moderation_resources(_moderator=Depends(moderator)):
    with connect() as db:
        rows = db.execute("SELECT id, title, category, description, published FROM wellness_resources ORDER BY id DESC").fetchall()
    return [dict(row) for row in rows]


@app.post("/moderation/resources")
def create_resource(body: ResourceInput, _moderator=Depends(moderator)):
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO wellness_resources(title, category, description, published) VALUES (?, ?, ?, ?)",
            (body.title.strip(), body.category.strip(), body.description.strip(), int(body.published)),
        )
        resource = db.execute(
            "SELECT id, title, category, description, published FROM wellness_resources WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
    return dict(resource)


@app.patch("/moderation/resources/{resource_id}")
def update_resource(resource_id: int, body: ResourceInput, _moderator=Depends(moderator)):
    with connect() as db:
        cursor = db.execute(
            "UPDATE wellness_resources SET title = ?, category = ?, description = ?, published = ? WHERE id = ?",
            (body.title.strip(), body.category.strip(), body.description.strip(), int(body.published), resource_id),
        )
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Resource not found.")
    return {"updated": True}


@app.post("/ai/chat")
def chat(body: ChatInput, authorization: Optional[str] = Header(default=None)):
    valid_messages = [
        {"role": message.get("role", ""), "content": (message.get("content") or message.get("text") or "").strip()}
        for message in body.messages
        if message.get("role") in ("user", "assistant") and (message.get("content") or message.get("text") or "").strip()
    ]
    if not valid_messages:
        raise HTTPException(status_code=422, detail="Add a message to continue.")
    latest = valid_messages[-1]["content"][:4000]
    if CRISIS_PATTERN.search(latest):
        return {"reply": CRISIS_REPLY, "crisis": True, "mode": "safety"}

    user_id = None
    if authorization and authorization.startswith("Bearer "):
        token = decode_token(authorization[7:])
        user_id = token["sub"]
    if body.remember:
        with connect() as db:
            db.execute("INSERT INTO ai_conversation_sessions(user_id, consented, created_at) VALUES (?, 1, ?)", (user_id, utc_now()))

    if GEMINI_API_KEY:
        try:
            contents = []
            for message in valid_messages[-12:]:
                contents.append({"role": "model" if message["role"] == "assistant" else "user", "parts": [{"text": message["content"][:4000]}]})
            result = post_json({
                "system_instruction": {"parts": [{"text": (
                    "You are Mira, a warm and non-judgmental student wellbeing companion. "
                    "You are not a doctor, therapist, or counselor. Never diagnose, recommend medication, "
                    "or encourage dependence on you. Offer brief empathy, practical gentle coping skills, "
                    "and an optional question. Encourage trusted people and qualified professionals when appropriate. "
                    "If a user signals self-harm, suicide, or imminent danger, do not continue ordinary chat: "
                    "tell them to call 112 for immediate danger in India or contact Tele-MANAS at 14416."
                )}]},
                "contents": contents,
                "generationConfig": {"temperature": 0.6, "maxOutputTokens": 250},
            })
            reply = result["candidates"][0]["content"]["parts"][0]["text"].strip()
            return {"reply": reply, "crisis": False, "mode": "gemini"}
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, json.JSONDecodeError) as error:
            raise HTTPException(status_code=502, detail="The AI service is temporarily unavailable. Please try again or use the support resources.") from error

    reply = next((response for pattern, response in DEMO_REPLIES if pattern.search(latest)), DEFAULT_DEMO_REPLY)
    return {"reply": reply, "crisis": False, "mode": "demo"}
