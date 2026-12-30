export const STATUS_LABELS = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  ARRIVED: "Đã đến",
  SEATED: "Đang phục vụ",
  COMPLETED: "Đã kết thúc",
  REJECTED: "Từ chối",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Không đến",
} as const;
export const SOURCE_LABELS = {
  WEB: "Khách đặt qua website",
  // Reception enters both phone and desk bookings on one form, so they read the same.
  PHONE: "Lễ tân tạo",
  WALK_IN: "Lễ tân tạo",
} as const;
/** Short source names for list tags. */
/** Who made the booking, spelled out on the detail and edit screens. */
export const SOURCE_ORIGINS = {
  WEB: "Khách tự đặt",
  PHONE: "Lễ tân tạo",
  WALK_IN: "Lễ tân tạo",
} as const;
export const SOURCE_TAGS = {
  WEB: "Web",
  PHONE: "Lễ tân",
  WALK_IN: "Lễ tân",
} as const;
