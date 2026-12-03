import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.v1.router import api_router
from app.core.cache import close_cache, init_cache
from app.core.config import settings
from app.core.exceptions import (
    AppException,
    app_exception_handler,
    http_exception_handler,
    integrity_exception_handler,
    unhandled_exception_handler,
    validation_exception_handler,
)
from app.core.logging import configure_logging
from app.db.session import get_db
from app.realtime import manager

logger = logging.getLogger("sboms.request")

configure_logging()


@asynccontextmanager
async def lifespan(_: FastAPI):
    manager.bind_loop(asyncio.get_running_loop())
    init_cache()
    logger.info("%s starting in %s mode", settings.project_name, settings.environment)
    yield
    await manager.close_all()
    close_cache()
    logger.info("%s stopped", settings.project_name)


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.project_name,
        version="1.0.0",
        description=(
            "Service Booking & Order Management System API. "
            "Customers browse services and manage bookings; admins manage "
            "services, users and the full booking lifecycle."
        ),
        lifespan=lifespan,
        openapi_tags=[
            {"name": "Authentication", "description": "Registration, login and profile"},
            {"name": "Services", "description": "Browse and manage services"},
            {"name": "Bookings", "description": "Customer booking lifecycle"},
            {"name": "Admin", "description": "Administrative booking oversight"},
            {"name": "Users", "description": "User administration"},
            {"name": "Chat", "description": "Real-time customer support messaging"},
            {"name": "Admin Chat", "description": "Administrator chat inbox"},
            {"name": "Notifications", "description": "In-app notification feed"},
            {"name": "Realtime", "description": "Authenticated WebSocket event stream"},
        ],
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID", "X-Process-Time"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        request.state.request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
        started = time.perf_counter()
        response = await call_next(request)
        duration_ms = (time.perf_counter() - started) * 1000
        logger.info(
            "%s %s -> %s (%.1f ms) request_id=%s",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
            request.state.request_id,
        )
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["X-Process-Time"] = f"{duration_ms:.1f}ms"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response

    app.add_exception_handler(AppException, app_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(IntegrityError, integrity_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)

    app.include_router(api_router, prefix=settings.api_v1_prefix)

    @app.get("/health", tags=["Health"], summary="Service and database health check")
    def health(db: Session = Depends(get_db)) -> dict[str, str]:
        db.execute(text("SELECT 1"))
        return {"status": "ok"}

    @app.get("/", tags=["Health"], summary="API metadata")
    def root() -> dict[str, str]:
        return {
            "name": settings.project_name,
            "docs": "/docs",
            "version": "1.0.0",
        }

    return app


app = create_app()
