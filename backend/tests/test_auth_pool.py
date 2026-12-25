import asyncio
import json
import time
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import httpx
import jwt
import pytest
from app.gateway import Gateway, Problem
from app.main import NoCookies, app
from app.tokens import SigningKeys
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import Request

HOST = "https://fixture.invalid"
ISSUER = HOST + "/auth/v1"
USER = str(uuid4())


def test_clock_skew_rechecks_signed_token_once(caplog):
    private_key = ec.generate_private_key(ec.SECP256R1())
    cache = SigningKeys(None)
    cache.keys[ISSUER, "fixture"] = private_key.public_key()
    cache.expires = time.monotonic() + 300
    now = int(time.time())

    def check(**changes):
        token = jwt.encode(
            {
                "sub": USER,
                "aud": "authenticated",
                "iss": ISSUER,
                "role": "authenticated",
                "iat": now + 1,
                "exp": now + 60,
                **changes,
            },
            private_key,
            algorithm="ES256",
            headers={"kid": "fixture"},
        )
        with patch("jwt.api_jwt.datetime") as clock, patch("asyncio.sleep") as wait:
            clock.now.side_effect = [
                datetime.fromtimestamp(now + offset, tz=timezone.utc) for offset in (0, 1)
            ]
            try:
                return asyncio.run(cache.verify(token, ISSUER, AsyncMock()))
            finally:
                wait.assert_awaited_once()
                assert token not in caplog.text

    assert str(check()) == USER
    assert "reason=not_yet_valid" in caplog.text
    assert USER not in caplog.text
    with pytest.raises(jwt.ImmatureSignatureError):
        check(nbf=now + 30)
    with pytest.raises(jwt.ExpiredSignatureError):
        check(exp=now + 1)
    with pytest.raises(jwt.InvalidAudienceError):
        check(aud="anon")


def test_verification_rotation_and_fallback():
    async def run():
        keys = [ec.generate_private_key(ec.SECP256R1()) for _ in range(2)]
        visits = []
        current = 0

        def mock(request):
            visits.append(request)
            assert str(request.url) == ISSUER + "/.well-known/jwks.json"
            assert "authorization" not in request.headers
            if current is None:
                return httpx.Response(503)
            public = json.loads(
                jwt.algorithms.ECAlgorithm.to_jwk(keys[current].public_key())
            )
            return httpx.Response(
                200,
                json={"keys": [dict(public, alg="ES256", kid=str(current), use="sig")]},
            )

        def sign(idx=0, **changes):
            claims = {
                "sub": USER,
                "aud": "authenticated",
                "iss": ISSUER,
                "exp": int(time.time()) + 3600,
                "role": "authenticated",
            }
            return jwt.encode(
                claims | changes,
                keys[idx],
                algorithm="ES256",
                headers={"kid": str(idx)},
            )

        async def denied():
            raise Problem(401, "Invalid")

        async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as client:
            cache = SigningKeys(client)

            async def check(token):
                return await cache.verify(token, ISSUER, denied)

            token = sign()
            assert all(
                str(uid) == USER
                for uid in await asyncio.gather(check(token), check(token))
            )
            assert len(visits) == 1
            sig = token.rsplit(".", 1)[1]
            bad = token[: -len(sig)] + ("a" if sig[0] != "a" else "b") + sig[1:]
            for sample in (
                bad,
                sign(exp=1),
                sign(iss="https://other.invalid"),
                sign(aud="anon"),
                sign(role="service_role"),
                sign(sub=""),
                sign(is_anonymous=True),
                sign(exp=None),
                "invalid",
                jwt.encode(
                    {"sub": USER}, "x" * 32, algorithm="HS256", headers={"kid": "0"}
                ),
            ):
                with pytest.raises((jwt.PyJWTError, ValueError)):
                    await check(sample)
            assert len(visits) == 1
            current = 1
            assert str(await check(sign(1))) == USER
            assert len(visits) == 2
            cache.expires = 0
            current = None
            with pytest.raises(Problem):
                await check(sign(1))

            async def remote():
                return {"id": USER}

            assert str(await cache.verify(token, ISSUER, remote)) == USER
            with pytest.raises(jwt.PyJWTError):
                await cache.verify(sign(sub=str(uuid4())), ISSUER, remote)
            with pytest.raises(jwt.PyJWTError):
                await cache.verify(sign(aud="other"), ISSUER, remote)

    asyncio.run(run())


def test_pool_isolation_and_shutdown(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", HOST)
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test")

    async def run():
        async def mock(request):
            await asyncio.sleep(0)
            assert "cookie" not in request.headers
            return httpx.Response(
                200,
                json=request.headers.get("authorization", "public"),
                headers={"set-cookie": "session=private; Path=/"},
            )

        async with app.router.lifespan_context(app):
            pool = app.state.client
            assert isinstance(pool.cookies.jar, NoCookies)
            request = Request({"type": "http", "app": app})
            async with httpx.AsyncClient(
                transport=httpx.MockTransport(mock), cookies=NoCookies()
            ) as client:
                app.state.client = client

                async def get(token):
                    return await Gateway(request, token).request("GET", "/test")

                assert await asyncio.gather(get("a"), get(None), get("b")) == [
                    "Bearer a",
                    "public",
                    "Bearer b",
                ]
                assert await get(None) == "public" and not client.cookies
                assert "authorization" not in client.headers
        assert pool.is_closed

    asyncio.run(run())
