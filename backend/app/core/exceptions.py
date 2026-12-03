from typing import Any

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppException(Exception):
    """Domain-level exception rendered by the central exception handler."""

    def __init__(
        self,
        status_code: int,
        detail: str,
        code: str = "error",
        *,
        headers: dict[str, str] | None = None,
        errors: list[dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
        self.code = code
        self.headers = headers
        self.errors = errors


def _request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "-")


def _response(
    status_code: int,
    payload: dict[str, Any],
    *,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    response_headers = {"X-Request-ID": payload.get("request_id", "-")}
    if headers:
        response_headers.update(headers)
    return JSONResponse(status_code=status_code, content=payload, headers=response_headers)


async def app_exception_handler(request: Request, exc: AppException) -> JSONResponse:
    payload: dict[str, Any] = {
        "detail": exc.detail,
        "code": exc.code,
        "request_id": _request_id(request),
    }
    if exc.errors:
        payload["errors"] = exc.errors
    return _response(exc.status_code, payload, headers=exc.headers)


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
    return _response(
        exc.status_code,
        {
            "detail": detail,
            "code": f"http_{exc.status_code}",
            "request_id": _request_id(request),
        },
        headers=exc.headers,
    )


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    errors = [
        {
            "field": ".".join(str(part) for part in error.get("loc", []) if part != "body"),
            "message": error.get("msg", "Invalid value"),
            "type": error.get("type", "value_error"),
        }
        for error in exc.errors()
    ]
    return _response(
        422,
        {
            "detail": "Validation failed",
            "code": "validation_error",
            "errors": jsonable_encoder(errors),
            "request_id": _request_id(request),
        },
    )


async def integrity_exception_handler(request: Request, exc: IntegrityError) -> JSONResponse:
    return _response(
        409,
        {
            "detail": "The operation conflicts with existing data.",
            "code": "data_conflict",
            "request_id": _request_id(request),
        },
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    import logging

    logging.getLogger("sboms.errors").exception(
        "Unhandled error request_id=%s path=%s", _request_id(request), request.url.path
    )
    return _response(
        500,
        {
            "detail": "An unexpected error occurred.",
            "code": "internal_error",
            "request_id": _request_id(request),
        },
    )
