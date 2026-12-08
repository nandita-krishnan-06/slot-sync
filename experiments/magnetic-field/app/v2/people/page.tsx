import { People } from "./roster";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  return (
    <People
      initial={(await searchParams).view === "groups" ? "Groups" : "Friends"}
    />
  );
}
