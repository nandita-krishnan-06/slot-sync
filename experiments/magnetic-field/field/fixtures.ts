export const participants = [
  "Aditi Rao",
  "Arjun Mehta",
  "Diya Sen",
  "Farah Khan",
  "Ishan Das",
  "Kavya Shah",
  "Leena Roy",
  "Maya Iyer",
  "Neel Sethi",
  "Noor Ali",
  "Om Nair",
  "Rhea Joshi",
  "Rohan Gill",
  "Sana Bose",
  "Tara Menon",
  "Vihaan Jain",
  "Zara Sood",
  "Aman Pal",
  "Mira Dey",
  "Reva Patil",
].map((name, index) => ({ id: index + 1, name }));

const validIds = new Set(participants.map(({ id }) => id));
export const fixtureCounts = [0, 1, 2, 3, 4, 5, 6, 10, 20] as const;
export const startingCount = 3;

export function selection(ids: Iterable<number>): number[] {
  return [...new Set(ids)]
    .filter((id) => validIds.has(id))
    .sort((a, b) => a - b);
}

export function fixture(count: number): number[] {
  return participants.slice(0, count).map(({ id }) => id);
}

export function toggle(ids: number[], id: number): number[] {
  return ids.includes(id)
    ? ids.filter((selected) => selected !== id)
    : selection([...ids, id]);
}
