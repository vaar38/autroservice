from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from app.config import ACCESS_TOKEN_MINUTES, SECRET_KEY
from app.db import get_db
from app.models import Role, User

password_hash = PasswordHash.recommended()
dummy_hash = password_hash.hash("timing-check-password")
bearer = HTTPBearer(auto_error=False)


def unauthorized():
    return HTTPException(401, "Войдите в аккаунт", headers={"WWW-Authenticate": "Bearer"})


def create_token(user_id):
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": str(user_id),
            "iat": now,
            "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES),
            "iss": "autoservice",
            "aud": "autoservice-api",
        },
        SECRET_KEY,
        algorithm="HS256",
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
):
    if credentials is None:
        raise unauthorized()
    try:
        claims = jwt.decode(
            credentials.credentials,
            SECRET_KEY,
            algorithms=["HS256"],
            audience="autoservice-api",
            issuer="autoservice",
            options={"require": ["sub", "exp", "iat"]},
        )
        user_id = int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError):
        raise unauthorized()
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise unauthorized()
    user.role_code = db.get(Role, user.role_id).code
    return user


def require_roles(*roles):
    def dependency(user=Depends(get_current_user)):
        if user.role_code not in roles:
            raise HTTPException(403, "Недостаточно прав для этого действия")
        return user

    return dependency


customer_only = require_roles("customer")
advisor_only = require_roles("advisor", "admin")
mechanic_only = require_roles("mechanic", "admin")
staff_only = require_roles("advisor", "mechanic", "admin")
admin_only = require_roles("admin")
