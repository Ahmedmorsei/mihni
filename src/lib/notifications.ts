// Notifications v1 helpers.

export type NotificationRow = {
  id: string;
  user_id: string;
  actor_id: string;
  type: "message" | "review";
  target_id: string;
  read_at: string | null;
  created_at: string;
};

export function notificationText(row: NotificationRow, actorName: string): string {
  return row.type === "message"
    ? `رسالة جديدة من ${actorName}`
    : `تقييم جديد من ${actorName}`;
}

export function notificationHref(row: NotificationRow, ownUsername: string | null): string {
  if (row.type === "message") return `/messages/${row.target_id}`;
  return ownUsername ? `/pro/${ownUsername}` : "/dashboard";
}

export function unreadCount(rows: NotificationRow[]): number {
  return rows.filter((row) => row.read_at === null).length;
}
