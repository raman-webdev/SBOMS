from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.chat import ChatMessageCreate, ChatMessageOut, ConversationDetail
from app.services import chat_service

router = APIRouter(prefix="/chat", tags=["chat"])


@router.get("/conversation", response_model=ConversationDetail)
def get_conversation(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> ConversationDetail:
    conversation = chat_service.customer_conversation_for(db, user)
    return chat_service.get_detail(db, conversation, user)


@router.post("/messages", response_model=ChatMessageOut, status_code=201)
def send_message(
    payload: ChatMessageCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ChatMessageOut:
    conversation = chat_service.customer_conversation_for(db, user)
    message = chat_service.create_message(db, conversation, user, payload.body)
    return ChatMessageOut.model_validate(message)


@router.post("/read")
def mark_read(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> dict[str, int]:
    conversation = chat_service.customer_conversation_for(db, user)
    return {"updated": chat_service.mark_conversation_read(db, conversation, user)}
