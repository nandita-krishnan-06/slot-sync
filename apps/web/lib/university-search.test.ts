import { describe, expect, it } from "vitest";
import type { University } from "@/lib/api";
import { index, initials, search } from "./university-search";

let n = 0;
const uni = (
  name: string,
  city: string,
  aliases: string[] = [],
): University => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
  name,
  city,
  state: null,
  aliases,
});

const LIST = index([
  uni("Vellore Institute of Technology", "Vellore", ["VIT Vellore"]),
  uni("Vellore Institute of Technology, Chennai", "Chennai", ["VIT Chennai"]),
  uni("VIT Bhopal University", "Bhopal", ["VIT Bhopal"]),
  uni("Birla Institute of Technology and Science, Pilani", "Pilani", [
    "BITS Pilani",
  ]),
  uni("Birla Institute of Technology and Science, Pilani, Goa Campus", "Goa", [
    "BITS Goa",
  ]),
  uni("Indian Institute of Technology Bombay", "Mumbai", ["IIT Bombay"]),
  uni("University of Delhi", "New Delhi", ["DU"]),
  uni("Anna University", "Chennai"),
]);

const names = (q: string) => search(LIST, q).map((u) => u.name);

describe("university search", () => {
  it("builds initials from the main name", () => {
    expect(initials("Vellore Institute of Technology, Chennai")).toBe("vit");
    expect(initials("Birla Institute of Technology and Science, Pilani")).toBe(
      "bits",
    );
    expect(initials("Indian Institute of Technology (BHU) Varanasi")).toBe(
      "iitv",
    );
  });

  it("lists everything A to Z for an empty query", () => {
    expect(names("")).toHaveLength(8);
    expect(names("")[0]).toBe("Anna University");
  });

  it("finds short forms and campuses", () => {
    expect(names("vit")).toEqual(
      expect.arrayContaining([
        "Vellore Institute of Technology",
        "Vellore Institute of Technology, Chennai",
        "VIT Bhopal University",
      ]),
    );
    expect(names("bits")).toHaveLength(2);
    expect(names("bits goa")).toEqual([
      "Birla Institute of Technology and Science, Pilani, Goa Campus",
    ]);
    expect(names("vit chennai")).toEqual([
      "Vellore Institute of Technology, Chennai",
    ]);
    expect(names("iit bom")[0]).toBe("Indian Institute of Technology Bombay");
    expect(names("du")[0]).toBe("University of Delhi");
  });

  it("matches word starts in any order and ignores case and punctuation", () => {
    expect(names("chennai vellore")).toEqual([
      "Vellore Institute of Technology, Chennai",
    ]);
    expect(names("VELLO")[0]).toBe("Vellore Institute of Technology");
    expect(names("delhi,")).toContain("University of Delhi");
    expect(names("zzz")).toEqual([]);
  });
});
