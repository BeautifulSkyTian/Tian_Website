"""Supabase ES256 access tokens. Cache public keys only, never identities."""

import asyncio
import logging
from time import monotonic
from uuid import UUID

import httpx
import jwt

logger = logging.getLogger(__name__)


class SigningKeys:
    def __init__(self, client: httpx.AsyncClient):
        self.client = client
        self.keys = {}
        self.expires = 0
        self.lock = asyncio.Lock()

    async def find(self, issuer, kid):
        # The issuer comes exclusively from server configuration.
        async with self.lock:
            if monotonic() < self.expires and (issuer, kid) in self.keys:
                return self.keys[issuer, kid]
            try:
                response = await self.client.get(issuer + "/.well-known/jwks.json")
                response.raise_for_status()
                keys = {
                    (issuer, key["kid"]): jwt.PyJWK.from_dict(key, algorithm="ES256")
                    for key in response.json()["keys"]
                    if key.get("alg") == "ES256"
                    and key.get("kty") == "EC"
                    and key.get("crv") == "P-256"
                    and key.get("use", "sig") == "sig"
                    and "d" not in key
                }
            except (
                httpx.HTTPError,
                jwt.PyJWTError,
                ValueError,
                TypeError,
                KeyError,
                AttributeError,
            ):
                return None
            self.keys = keys
            self.expires = monotonic() + 300
            return keys.get((issuer, kid))

    async def verify(self, token, issuer, remote_user):
        header = jwt.get_unverified_header(token)
        kid = header.get("kid")
        if header.get("alg") != "ES256" or not isinstance(kid, str) or not kid:
            raise jwt.InvalidTokenError()
        key = await self.find(issuer, kid)
        options = {
            "require": ["exp", "iss", "aud", "sub", "role"],
            "strict_aud": True,
            "verify_exp": True,
            "verify_iss": True,
            "verify_aud": True,
            "verify_sub": True,
            "verify_nbf": True,
            "verify_iat": True,
        }
        if key is None:
            # Supabase must verify this exact bearer token before we can read
            # its claims during a discovery outage or rotation.
            user = await remote_user()
            remote_id = UUID(user["id"])
            options["verify_signature"] = False

        def decode():
            return jwt.decode(
                token,
                key,
                algorithms=["ES256"],
                issuer=issuer,
                audience="authenticated",
                options=options,
            )

        try:
            claims = decode()
        except jwt.ImmatureSignatureError:
            # A just-issued token may arrive before the local clock reaches
            # iat. Wait once and repeat every check, including nbf and exp.
            logger.warning("admin_auth stage=jwt reason=not_yet_valid retry=1")
            await asyncio.sleep(1.25)
            claims = decode()
        uid = UUID(claims["sub"])
        if (
            claims["role"] != "authenticated"
            or claims.get("is_anonymous", False) is not False
            or type(claims["exp"]) is not int
            or (key is None and uid != remote_id)
        ):
            raise jwt.InvalidTokenError()
        return uid
