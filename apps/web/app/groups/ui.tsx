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
          ? "rounded border border-red-700 bg-red-50 p-3 text-red-900"
          : "rounded border border-slate-400 bg-white p-3"
      }
    >
      {notice.text(name)}
    </p>
  );
}
