export type Role = "RECEPTIONIST" | "WAITER" | "KITCHEN" | "CASHIER" | "MANAGER";
export interface Staff {
  id: string;
  name: string;
  username: string;
  role: Role;
  shift: string;
  /** Start of the shift the staff member is on now; absent when not on a scheduled shift. */
  shiftStartsAt?: string;
  areaId?: string;
  shiftId?: string;
}
export interface AuthenticationRepository {
  signIn(username: string, password: string): Promise<Staff>;
}
