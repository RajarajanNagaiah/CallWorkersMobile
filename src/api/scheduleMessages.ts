import { api } from "./client";

/* 📅 Private messages between the customer and the chosen worker (2027-01-01). Numbers, UPI ids and addresses are hidden by the server. */

export type ChatRole = "customer" | "worker";

export interface ScheduleMessage {
  messageId: number;
  senderRole: "CUSTOMER" | "WORKER" | "ADMIN";
  mine: boolean;
  body: string;
  /** Contact details were hidden in this message. */
  hidden: boolean;
  sentAt: string;
  read: boolean;
}

export interface ScheduleMessages {
  seriesId: number;
  otherName: string;
  category: string;
  canSend: boolean;
  closedNote: string | null;
  maxLetters: number;
  readableUntil: string | null;
  messages: ScheduleMessage[];
}

const base = (role: ChatRole, seriesId: number) => `/api/${role === "customer" ? "customers" : "workers"}/schedules/${seriesId}/messages`;

export const getScheduleMessages = async (role: ChatRole, seriesId: number) => (await api.get<ScheduleMessages>(base(role, seriesId))).data;

export const sendScheduleMessage = async (role: ChatRole, seriesId: number, body: string) =>
  (await api.post<ScheduleMessage>(base(role, seriesId), { body })).data;
