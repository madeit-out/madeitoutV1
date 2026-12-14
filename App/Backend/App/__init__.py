import os

from amadeus import Client
from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from flask_bcrypt import Bcrypt
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_socketio import SocketIO  # Import SocketIO
from oauthlib.oauth2 import WebApplicationClient
from pymongo import MongoClient

# Initialize SocketIO globally, but without the app instance yet.
# This instance will be initialized with the app inside create_app().
socketio = SocketIO()

# Rate limiter, shared across the app; routes opt in with @limiter.limit(...).
limiter = Limiter(key_func=get_remote_address)

GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID")
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET")
GOOGLE_DISCOVERY_URL = "https://accounts.google.com/.well-known/openid-configuration"

# OAuth 2 client setup
google_oauth_client = WebApplicationClient(GOOGLE_CLIENT_ID)


def create_app():
    load_dotenv()
    app = Flask(__name__)

    app.config["MONGO_URI"] = os.getenv("MONGO_URI")

    secret_key = os.environ.get("SECRET_KEY")
    if not secret_key:
        if os.getenv("RENDER_EXTERNAL_URL"):
            # Running on Render (production) with no SECRET_KEY set — fail
            # loudly instead of silently signing sessions with a public,
            # hardcoded default.
            raise RuntimeError(
                "SECRET_KEY environment variable must be set in production"
            )
        secret_key = "dev-only-insecure-secret-key"  # local/dev/test fallback only
    app.secret_key = secret_key

    # Proxy awareness, cookie flags, body size limit and security headers.
    from .security import init_security
    from .validation import register_error_handler

    init_security(app)
    register_error_handler(app)

    # Falls back to SECRET_KEY (which is required in production) when unset,
    # rather than flask-jwt-extended refusing to sign anything.
    app.config["JWT_SECRET_KEY"] = os.getenv("JWT_SECRET_KEY") or secret_key
    # Rate limits live in process memory (one gunicorn worker); point
    # RATELIMIT_STORAGE_URI at Redis if the app ever runs more workers.
    app.config.setdefault(
        "RATELIMIT_STORAGE_URI", os.getenv("RATELIMIT_STORAGE_URI", "memory://")
    )
    app.config["RATELIMIT_HEADERS_ENABLED"] = True

    try:
        app.amadeus = Client(
            client_id=os.getenv("AMADEUS_CLIENT_ID"),
            client_secret=os.getenv("AMADEUS_CLIENT_SECRET"),
        )
    except Exception as e:
        print(f"Failed to initialize Amadeus client: {e}")
        app.amadeus = None

    # Explicit CORS allowlist — "*" combined with supports_credentials=True
    # let any site make authenticated requests against this API.
    # The Vite dev server origins are only allowed outside production.
    from .security import is_production

    dev_origins = [] if is_production() else ["http://localhost:5173", "http://127.0.0.1:5173"]
    allowed_origins = dev_origins + [
        os.getenv("FRONTEND_URL"),
        os.getenv("RENDER_EXTERNAL_URL"),
    ]
    allowed_origins = [origin for origin in allowed_origins if origin]

    # Apply CORS globally for HTTP requests
    CORS(
        app,
        supports_credentials=True,
        origins=allowed_origins,
    )

    JWTManager(app)

    limiter.init_app(app)

    socket_debug = os.getenv("SOCKETIO_DEBUG") == "1"
    # Initialize SocketIO with the Flask app here with proper configuration
    socketio.init_app(
        app,
        # Same allowlist as HTTP CORS, so FRONTEND_URL works for sockets too.
        cors_allowed_origins=allowed_origins,
        async_mode="threading",  # Specify async mode
        # Verbose Socket.IO logs print every packet, chat text included, so
        # they're opt-in (SOCKETIO_DEBUG=1) rather than on in production.
        logger=socket_debug,
        engineio_logger=socket_debug,
        max_http_buffer_size=64 * 1024,  # chat messages are capped far below this
        transports=["polling", "websocket"],  # Support both transports
        allow_upgrades=True,
        ping_timeout=60,
        ping_interval=25,
    )

    # Store socketio instance in app.extensions for access in other modules
    app.extensions["socketio"] = socketio

    # Add Google OAuth client to app extensions
    app.google_oauth_client = google_oauth_client
    app.google_discovery_url = GOOGLE_DISCOVERY_URL

    # Bcrypt init
    bcrypt = Bcrypt(app)
    app.bcrypt = bcrypt
    app.extensions["bcrypt"] = bcrypt

    # Mongo init
    mongo_client = MongoClient(app.config["MONGO_URI"])
    app.db = mongo_client["made_it_out"]

    # Register Blueprints
    # CRUCIAL: Import the sockets module to register namespace handlers
    # This must come AFTER socketio.init_app() so the socketio instance is ready
    from .routes import sockets  # noqa: F401  (registers the /chat handlers)
    from .routes.ai import ai_bp
    from .routes.auth import auth_bp
    from .routes.booking import booking_bp
    from .routes.events import events_bp
    from .routes.trips import trips_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(trips_bp, url_prefix="/api/trips")
    app.register_blueprint(events_bp, url_prefix="/api/events")
    app.register_blueprint(ai_bp, url_prefix="/api/ai")
    app.register_blueprint(booking_bp, url_prefix="/api/booking")

    # Debug event handlers (optional, for troubleshooting). Logged at
    # debug level instead of printed — socketio's own logger/engineio_logger
    # already cover this at info level, so this is just extra detail when
    # you need it, not stdout noise on every connection in production.
    @socketio.on("connect")
    def handle_connect():
        app.logger.debug(f"🔌 Client connected to main namespace: {request.sid}")

    @socketio.on("disconnect")
    def handle_disconnect():
        app.logger.debug(f"🔌 Client disconnected from main namespace: {request.sid}")

    @app.route("/api/health")
    def health():
        """Liveness check for Render and the deploy workflow.

        Reports the deployed commit so CD can confirm the new build is live,
        and pings MongoDB so a broken database shows up as 503.
        """
        commit = os.getenv("RENDER_GIT_COMMIT", "local")
        try:
            app.db.client.admin.command("ping")
            database = "ok"
        except Exception as exc:  # any driver error means the DB is unusable
            app.logger.warning("Health check could not reach MongoDB: %s", exc)
            database = "unreachable"
        status = 200 if database == "ok" else 503
        return jsonify({"status": "ok" if status == 200 else "degraded",
                        "database": database, "commit": commit}), status

    # Serve Vite frontend
    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_frontend(path):
        dist_path = os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "../../frontend/dist"
        )

        # If file exists, serve it
        if path != "" and os.path.exists(os.path.join(dist_path, path)):
            return send_from_directory(dist_path, path)

        # Otherwise serve index.html (React router)
        return send_from_directory(dist_path, "index.html")

    # Return both the Flask app and the global socketio instance
    return app, socketio
