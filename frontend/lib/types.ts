export type Role = "CUSTOMER" | "ADMIN";

export type BookingStatus =
  | "PENDING"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: number;
  name: string;
  description: string | null;
  category: string | null;
  price: string;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Booking {
  id: number;
  user_id: number;
  service_id: number;
  scheduled_at: string;
  status: BookingStatus;
  notes: string | null;
  price_at_booking: string;
  created_at: string;
  updated_at: string;
  service: Service;
  user: User;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  body: string;
  read_at: string | null;
  created_at: string;
  sender: User;
}

export interface Conversation {
  id: number;
  customer: User;
  last_message: ChatMessage | null;
  unread_count: number;
  updated_at: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  messages: ChatMessage[];
}

export interface NotificationItem {
  id: number;
  user_id: number;
  type: string;
  title: string;
  body: string;
  data: {
    link?: string;
    customer_id?: number;
    booking_id?: number;
    status?: string;
    [key: string]: unknown;
  } | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationList {
  items: NotificationItem[];
  unread_count: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface AdminStats {
  total_users: number;
  total_services: number;
  active_services: number;
  total_bookings: number;
  bookings_by_status: Record<string, number>;
  upcoming_bookings: number;
}

export interface ApiErrorPayload {
  detail?: string;
  code?: string;
  errors?: { field: string; message: string; type: string }[];
  request_id?: string;
}

export interface ServicePayload {
  name: string;
  description: string | null;
  category: string | null;
  price: string;
  duration_minutes: number;
  is_active: boolean;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
}
