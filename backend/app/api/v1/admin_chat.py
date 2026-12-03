from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.session import get_db
from app.models.user import User
from app.schemas.chat import ChatMessageCreate, ChatMessageOut, ConversationDetail, ConversationOut
from app.services import chat_service

router = APIRouter(prefix="/admin/chat", tags=["admin-chat"])


@router.get("/conversations", response_model=list[ConversationOut])
def list_conversations(
    admin: User = Depends(get_current_admin), db: Session = Depends(get_db)
) -> list[ConversationOut]:
    return chat_service.list_admin_conversations(db, admin)


@router.get("/conversations/{customer_id}", response_model=ConversationDetail)
def get_conversation(
    customer_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> ConversationDetail:
    conversation = chat_service.admin_conversation_for(db, customer_id)
    return chat_service.get_detail(db, conversation, admin)


@router.post(
    "/conversations/{customer_id}/messages",
    response_model=ChatMessageOut,
    status_code=201,
)
def send_message(
    customer_id: int,
    payload: ChatMessageCreate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> ChatMessageOut:
    conversation = chat_service.admin_conversation_for(db, customer_id)
    message = chat_service.create_message(db, conversation, admin, payload.body)
    return ChatMessageOut.model_validate(message)


@router.post("/conversations/{customer_id}/read")
def mark_read(
    customer_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    conversation = chat_service.admin_conversation_for(db, customer_id)
    return {
        "updated": chat_service.mark_conversation_read(db, conversation, admin)
    }
