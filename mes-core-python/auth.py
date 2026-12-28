import hashlib
import hmac
import os
import secrets
from fastapi import HTTPException, Request, status
from itsdangerous import BadSignature, URLSafeTimedSerializer

SESSION_COOKIE_NAME = "praxis_session"
SESSION_MAX_AGE_SECONDS = 60 * 60 * 12


def _get_secret() -> str:
    return os.getenv("SECRET_KEY", "dev-only-change-me-in-env")


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(_get_secret(), salt="praxis-auth-session")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        _, salt, digest_hex = stored_hash.split("$", 2)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return hmac.compare_digest(dk.hex(), digest_hex)


def create_session_token(username: str, role: str) -> str:
    return _serializer().dumps({"username": username, "role": role})


def read_session(request: Request) -> dict | None:
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if not token:
        return None
    try:
        return _serializer().loads(token, max_age=SESSION_MAX_AGE_SECONDS)
    except BadSignature:
        return None


def require_session(request: Request) -> dict:
    session = read_session(request)
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Autenticação obrigatória.")
    return session


def require_local_only(request: Request) -> None:
    """
    Regra de segurança Cloudflare (Seção 5.6 do blueprint):
    Cadastro/Admin aceita requisições SOMENTE de 127.0.0.1 / ::1
    e SEM cabeçalhos de proxy externo (CF-Connecting-IP, X-Forwarded-For).
    """
    client_host = request.client.host if request.client else ""
    if client_host not in ("127.0.0.1", "::1"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso permitido apenas localmente.")
    if request.headers.get("CF-Connecting-IP") or request.headers.get("X-Forwarded-For"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cadastro bloqueado via proxy externo.")
