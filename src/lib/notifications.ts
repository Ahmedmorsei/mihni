// Notifications v1 helpers.

export type NotificationRow = {
  id: string;
  user_id: string;
  actor_id: string;
  type: "message" | "review" | "comment" | "reaction" | "follow";
  target_id: string;
  read_at: string | null;
  created_at: string;
};

export function notificationText(row: NotificationRow, actorName: string): string {
  switch (row.type) {
    case "message": return `رسالة جديدة من ${actorName}`;
    case "review": return `تقييم جديد من ${actorName}`;
    case "comment": return `علّق ${actorName} على منشورك`;
    case "reaction": return `تفاعل ${actorName} مع منشورك`;
    case "follow": return `بدأ ${actorName} بمتابعتك`;
  }
}

export function notificationHref(row: NotificationRow, ownUsername: string | null, actorUsername?: string | null): string {
  if (row.type === "message") return `/messages/${row.target_id}`;
  if (row.type === "comment" || row.type === "reaction") return "/#feed";
  if (row.type === "follow") return actorUsername ? `/pro/${actorUsername}` : "/discover";
  return ownUsername ? `/pro/${ownUsername}` : "/dashboard";
}

export function unreadCount(rows: NotificationRow[]): number {
  return rows.filter((row) => row.read_at === null).length;
}
