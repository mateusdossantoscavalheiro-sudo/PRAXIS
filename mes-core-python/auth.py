from collections import defaultdict, deque
import hashlib
import hmac
import os
import secrets
import time
from fastapi import HTTPException, Request, status
from itsdangerous import BadSignature, URLSafeTimedSerializer

SESSION_COOKIE_NAME = "praxis_session"
SESSION_MAX_AGE_SECONDS = 60 * 60 * 12

VALID_ROLES = {"admin", "operator", "viewer"}
WRITE_ROLES = {"admin", "operator"}

RATE_LIMIT_MAX = 5
RATE_LIMIT_WINDOW_S = 60.0
_auth_attempts: dict[str, deque[float]] = defaultdict(deque)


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


def create_session_token(username: str, role: str, uid: int | None = None) -> str:
    payload: dict = {"username": username, "role": role}
    if uid is not None:
        payload["uid"] = uid
    return _serializer().dumps(payload)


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


def is_local_request(request: Request) -> bool:
    """
    Regra de segurança Cloudflare (IEC 62443 Zona 3):
    Cadastro/Exclusão local aceita requisições SOMENTE de 127.0.0.1 / ::1
    e SEM cabeçalhos de proxy externo (CF-Connecting-IP, X-Forwarded-For, Forwarded).
    """
    client_host = request.client.host if request.client else ""
    if client_host not in ("127.0.0.1", "::1"):
        return False
    for header in ("CF-Connecting-IP", "X-Forwarded-For", "Forwarded"):
        if request.headers.get(header):
            return False
    return True


def require_local_only(request: Request) -> None:
    client_host = request.client.host if request.client else ""
    if client_host not in ("127.0.0.1", "::1"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Acesso permitido apenas localmente.")
    for header in ("CF-Connecting-IP", "X-Forwarded-For", "Forwarded"):
        if request.headers.get(header):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cadastro bloqueado via proxy externo.")


def check_rate_limit(client_ip: str, bucket_key: str) -> bool:
    key = f"{client_ip}:{bucket_key.strip().lower()}"
    now = time.monotonic()
    bucket = _auth_attempts[key]
    while bucket and (now - bucket[0]) > RATE_LIMIT_WINDOW_S:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_MAX:
        return False
    bucket.append(now)
    return True


def clear_rate_limit(client_ip: str, bucket_key: str) -> None:
    _auth_attempts.pop(f"{client_ip}:{bucket_key.strip().lower()}", None)


def reset_rate_limits() -> None:
    _auth_attempts.clear()
