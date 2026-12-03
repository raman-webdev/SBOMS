from fastapi import APIRouter

from app.api.v1 import (
    admin,
    admin_chat,
    auth,
    bookings,
    chat,
    notifications,
    services,
    users,
    ws,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(services.router)
api_router.include_router(bookings.router)
api_router.include_router(admin.router)
api_router.include_router(chat.router)
api_router.include_router(admin_chat.router)
api_router.include_router(notifications.router)
api_router.include_router(ws.router)
