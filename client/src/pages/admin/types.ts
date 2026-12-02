export const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pendente",
  confirmed: "Confirmada",
  shipped: "Expedida",
  delivered: "Entregue",
  cancelled: "Cancelada",
};

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const STATUS_FILTERS: { value: OrderStatus | null; label: string }[] = [
  { value: null, label: "Todas" },
  { value: "pending", label: "Pendentes" },
  { value: "confirmed", label: "Confirmadas" },
  { value: "shipped", label: "Expedidas" },
  { value: "delivered", label: "Entregues" },
  { value: "cancelled", label: "Canceladas" },
];

export type AdminOrderItem = {
  id: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  selectedSize: string;
  selectedColor: string;
};

export type NotificationResult = { status: "sent" | "skipped" | "failed"; error?: string };

export type AdminOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: "cod";
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  province: string;
  municipality: string;
  subtotal: number;
  shippingFee: number;
  total: number;
  createdAt: Date;
  items: AdminOrderItem[];
  notification?: NotificationResult;
};

export type AdminProduct = {
  id: string;
  externalId: string;
  name: string;
  category: string;
  image: string;
  gallery: string[];
  tag: string;
  description: string;
  colors: string[];
  sizes: string[];
  price: number;
  stock: number;
  lowStockThreshold: number;
  active: boolean;
};

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  active: boolean;
};

export type AdminCustomer = {
  id: string;
  name: string;
  email: string;
  role: "client" | "admin";
  orderCount: number;
  totalSpent: number;
  lastOrderAt: Date | null;
  createdAt: Date;
};

export type AdminAuditLog = {
  id: string;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: string | null;
  createdAt: Date;
};

export type StoreSettings = {
  id: number;
  shippingFee: number;
  freeShippingThreshold: number;
  defaultLowStockThreshold: number;
  maxItemQuantity: number;
  maxItemsPerOrder: number;
  supportEmail: string;
  supportPhone: string;
  codEnabled: boolean;
  customerNotificationsEnabled: boolean;
  orderStatusTemplate: string;
  updatedAt: Date;
};

export type OrderHistoryEntry = {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  changedByName: string | null;
  note: string | null;
  createdAt: Date;
};

export type OrderNotificationLog = {
  id: string;
  channel: string;
  recipient: string;
  status: string;
  error: string | null;
  createdAt: Date;
};
