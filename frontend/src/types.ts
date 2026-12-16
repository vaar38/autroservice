export type Role = 'customer' | 'advisor' | 'mechanic' | 'admin';
export type OrderStatus =
  | 'requested'
  | 'rejected'
  | 'new'
  | 'diagnosing'
  | 'awaiting_approval'
  | 'approved'
  | 'in_progress'
  | 'ready'
  | 'completed'
  | 'cancelled';
export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export interface Token {
  access_token: string;
  user: User;
  expires_in: number;
}
export interface Vehicle {
  id: number;
  owner_id: number;
  brand: string;
  model: string;
  vin: string | null;
  registration_number: string;
  release_year: number;
  mileage: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export interface Service {
  id: number;
  name: string;
  category: string;
  description: string | null;
  base_price: string;
  duration_minutes: number;
  is_active: boolean;
  updated_at: string;
}
export interface Part {
  id: number;
  sku: string;
  name: string;
  manufacturer: string | null;
  unit_price: string;
  minimum_stock: number;
  stock_quantity: number;
  reserved_quantity: number;
  available_quantity: number;
  is_active: boolean;
  updated_at: string;
}
export interface Movement {
  id: number;
  part_id: number;
  work_order_id: number | null;
  actor_id: number;
  quantity_delta: number;
  reason: string;
  comment: string | null;
  created_at: string;
}
export interface ServiceLine {
  id: number;
  service_id: number;
  name_snapshot: string;
  quantity: number;
  unit_price: string;
  task_status: 'pending' | 'in_progress' | 'completed';
  result_note: string | null;
  started_at: string | null;
  completed_at: string | null;
}
export interface PartLine {
  id: number;
  part_id: number;
  name_snapshot: string;
  quantity: number;
  unit_price: string;
  stock_status: 'not_reserved' | 'reserved' | 'consumed' | 'released';
}
export interface Estimate {
  id: number;
  work_order_id: number;
  revision: number;
  status: 'draft' | 'sent' | 'approved' | 'rejected' | 'superseded';
  total_amount: string;
  created_by_id: number;
  decision_reason: string | null;
  created_at: string;
  sent_at: string | null;
  decided_at: string | null;
  services: ServiceLine[];
  parts: PartLine[];
}
export interface OrderSummary {
  customer_name?: string | null;
  vehicle_label?: string | null;
  registration_number?: string | null;
  id: number;
  customer_id: number;
  vehicle_id: number;
  advisor_id: number | null;
  mechanic_id: number | null;
  complaint: string;
  preferred_date: string | null;
  mileage_at_intake: number | null;
  diagnosis: string | null;
  status: OrderStatus;
  version: number;
  created_at: string;
  repair_started_at: string | null;
  completed_at: string | null;
}
export interface Order extends OrderSummary {
  customer: User;
  vehicle: Vehicle;
  advisor: User | null;
  mechanic: User | null;
  has_photo: boolean;
  estimates: Estimate[];
  history: {
    id: number;
    actor_id: number;
    previous_status: string | null;
    new_status: OrderStatus;
    reason: string | null;
    created_at: string;
  }[];
  payment: {
    id: number;
    recorded_by_id: number;
    amount: string;
    method: string;
    paid_at: string;
  } | null;
}
export interface Employee {
  id: number;
  full_name: string;
  role: Role;
}
export interface Report {
  date_from: string;
  date_to: string;
  completed_orders: number;
  revenue: string;
  average_repair_hours: string | null;
  active_orders: number;
  approved_open_amount: string;
  mechanics: { mechanic_id: number; full_name: string; active_orders: number }[];
  low_stock: Part[];
}
