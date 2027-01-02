import { api } from "./client";
import type { InboxItem, InboxLane } from "./types";

/** My 🔔 inbox, newest first (both lanes when lane is left out). */
export const getInbox = async (lane?: InboxLane) =>
  (await api.get<InboxItem[]>("/api/notifications/inbox", { params: { take: 60, ...(lane ? { lane } : {}) } })).data;
