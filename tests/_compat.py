"""Tiny shim so the tests do not depend on Starlette's old ``TestClient(client=...)`` argument.

Starlette used to accept a client address, so a test could pretend to be a phone on the Wi-Fi.
That argument is gone in current versions; wrapping the ASGI app and setting the scope's
``client`` keeps the same tests working on old and new Starlette.
"""


def client_for(app, address):
    from fastapi.testclient import TestClient

    async def wrapped(scope, receive, send):
        if scope.get("type") in ("http", "websocket"):
            scope = dict(scope)
            scope["client"] = address
        await app(scope, receive, send)

    return TestClient(wrapped)
