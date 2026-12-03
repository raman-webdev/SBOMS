from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AppException
from app.db.base import utcnow
from app.models.chat import ChatMessage, Conversation
from app.models.enums import Role
from app.models.notification import Notification
from app.models.user import User
from app.realtime import manager
from app.schemas.chat import ChatMessageOut, ConversationDetail, ConversationOut
from app.schemas.user import UserOut
from app.services import notification_service


def get_or_create_conversation(db: Session, customer_id: int) -> Conversation:
    conversation = db.scalar(
        select(Conversation).where(Conversation.customer_id == customer_id)
    )
    if conversation is not None:
        return conversation

    conversation = Conversation(customer_id=customer_id)
    db.add(conversation)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        conversation = db.scalar(
            select(Conversation).where(Conversation.customer_id == customer_id)
        )
        if conversation is None:
            raise
        return conversation
    db.refresh(conversation)
    return conversation


def get_or_create_customer_conversation(db: Session, customer: User) -> Conversation:
    return get_or_create_conversation(db, customer.id)


def _last_message(db: Session, conversation_id: int) -> ChatMessage | None:
    return db.scalar(
        select(ChatMessage)
        .options(selectinload(ChatMessage.sender))
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
        .limit(1)
    )


def _unread_count(db: Session, conversation: Conversation, viewer: User) -> int:
    query = select(func.count()).select_from(ChatMessage).where(
        ChatMessage.conversation_id == conversation.id,
        ChatMessage.read_at.is_(None),
    )
    if viewer.role == Role.ADMIN:
        query = query.where(ChatMessage.sender_id == conversation.customer_id)
    else:
        query = query.where(ChatMessage.sender_id != viewer.id)
    return int(db.scalar(query) or 0)


def build_conversation_out(
    db: Session, conversation: Conversation, viewer: User
) -> ConversationOut:
    last_message = _last_message(db, conversation.id)
    return ConversationOut(
        id=conversation.id,
        customer=UserOut.model_validate(conversation.customer),
        last_message=(
            ChatMessageOut.model_validate(last_message) if last_message else None
        ),
        unread_count=_unread_count(db, conversation, viewer),
        updated_at=last_message.created_at if last_message else conversation.updated_at,
    )


def list_admin_conversations(db: Session, admin: User) -> list[ConversationOut]:
    customers = list(
        db.scalars(
            select(User)
            .where(User.role == Role.CUSTOMER)
            .order_by(User.full_name, User.id)
        ).all()
    )
    items = []
    for customer in customers:
        conversation = get_or_create_conversation(db, customer.id)
        if conversation.customer_id != customer.id:
            conversation.customer = customer
        items.append(build_conversation_out(db, conversation, admin))
    items.sort(key=lambda item: item.updated_at, reverse=True)
    return items


def _recent_messages(db: Session, conversation_id: int, limit: int = 100) -> list[ChatMessage]:
    messages = list(
        db.scalars(
            select(ChatMessage)
            .options(selectinload(ChatMessage.sender))
            .where(ChatMessage.conversation_id == conversation_id)
            .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
            .limit(limit)
        ).all()
    )
    messages.reverse()
    return messages


def get_detail(
    db: Session, conversation: Conversation, viewer: User, *, mark_read: bool = True
) -> ConversationDetail:
    if mark_read:
        mark_conversation_read(db, conversation, viewer)
    return ConversationDetail(
        conversation=build_conversation_out(db, conversation, viewer),
        messages=[
            ChatMessageOut.model_validate(message)
            for message in _recent_messages(db, conversation.id)
        ],
    )


def create_message(
    db: Session, conversation: Conversation, sender: User, body: str
) -> ChatMessage:
    body = body.strip()
    if not body:
        raise AppException(422, "Message cannot be empty", "empty_message")

    message = ChatMessage(
        conversation_id=conversation.id, sender_id=sender.id, body=body
    )
    db.add(message)
    db.commit()
    message = db.scalar(
        select(ChatMessage)
        .options(selectinload(ChatMessage.sender))
        .where(ChatMessage.id == message.id)
    )
    assert message is not None

    message_payload = ChatMessageOut.model_validate(message).model_dump(mode="json")
    participant_ids = {conversation.customer_id, *notification_service.admin_ids(db)}
    manager.publish(
        participant_ids,
        {
            "type": "chat.message",
            "customer_id": conversation.customer_id,
            "message": message_payload,
        },
    )

    preview = body if len(body) <= 140 else f"{body[:137]}..."
    if sender.role == Role.ADMIN:
        notification_service.notify_users(
            db,
            [conversation.customer_id],
            type="chat.message",
            title=f"New message from {sender.full_name}",
            body=preview,
            data={"customer_id": conversation.customer_id, "link": "/chat"},
        )
    else:
        notification_service.notify_users(
            db,
            notification_service.admin_ids(db),
            type="chat.message",
            title=f"New message from {sender.full_name}",
            body=preview,
            data={
                "customer_id": conversation.customer_id,
                "link": f"/admin/chat?customer={conversation.customer_id}",
            },
        )
    return message


def mark_conversation_read(
    db: Session, conversation: Conversation, viewer: User, *, publish: bool = True
) -> int:
    query = select(ChatMessage).where(
        ChatMessage.conversation_id == conversation.id,
        ChatMessage.read_at.is_(None),
    )
    if viewer.role == Role.ADMIN:
        query = query.where(ChatMessage.sender_id == conversation.customer_id)
    else:
        query = query.where(ChatMessage.sender_id != viewer.id)
    message_ids = list(db.scalars(query).all())
    if not message_ids:
        return 0

    db.execute(
        update(ChatMessage)
        .where(ChatMessage.id.in_([message.id for message in message_ids]))
        .values(read_at=utcnow())
    )

    notifications = db.scalars(
        select(Notification).where(
            Notification.user_id == viewer.id,
            Notification.type == "chat.message",
            Notification.is_read.is_(False),
        )
    ).all()
    for notification in notifications:
        data = notification.data or {}
        if data.get("customer_id") == conversation.customer_id:
            notification.is_read = True

    db.commit()

    if publish:
        participant_ids = {
            conversation.customer_id,
            *notification_service.admin_ids(db),
        }
        manager.publish(
            participant_ids,
            {
                "type": "chat.read",
                "customer_id": conversation.customer_id,
                "reader_id": viewer.id,
            },
        )
    return len(message_ids)


def customer_conversation_for(db: Session, customer: User) -> Conversation:
    if customer.role != Role.CUSTOMER:
        raise AppException(
            403, "Customer access required", "customer_required"
        )
    return get_or_create_customer_conversation(db, customer)


def admin_conversation_for(db: Session, customer_id: int) -> Conversation:
    customer = db.get(User, customer_id)
    if customer is None or customer.role != Role.CUSTOMER:
        raise AppException(404, "Customer not found", "customer_not_found")
    return get_or_create_conversation(db, customer.id)
