const paths = {
  home: "M3 11 12 4l9 7v9h-6v-6H9v6H3Z",
  book: "M3 5h8l1 2 1-2h8v14h-8l-1 2-1-2H3ZM12 7v13",
  find: "M3 9h12m-4-4 4 4-4 4m10 2H9m4 4-4-4 4-4",
  people:
    "M15 19c0-6-12-6-12 0m6-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-6a3 3 0 0 1 0 6m0 3q4 0 4 5",
  moon: "M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z",
  sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10ZM12 1v3m0 16v3M1 12h3m16 0h3",
  orbit: "M2 15Q7 1 17 6t2 12Q9 24 2 15Zm3 2Q8 2 17 5t0 13Q8 24 5 17Z",
  arrow: "M4 12h15m-7-7 7 7-7 7",
};
export function Icon({ kind }: { kind: keyof typeof paths }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
