import { GROUP_NOTICES, isGroupNoticeCode } from "./notices";

/** The result of the last group action, read from the URL's notice code. */
export function GroupNotice({
  code,
  name = "the group",
}: {
  code: string | undefined;
  name?: string;
}) {
  if (!isGroupNoticeCode(code)) return null;
  const notice = GROUP_NOTICES[code];
  return (
    <p
      role={notice.tone === "error" ? "alert" : "status"}
      data-testid="notice"
      className={
        notice.tone === "error"
          ? "rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          : "rounded-r-control border-l-4 border-indigo bg-sheet px-4 py-3"
      }
    >
      {notice.text(name)}
    </p>
  );
}
