import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DEPARTMENTS } from "@/lib/study-options";
import { SuggestField } from "./fields";

function Harness() {
  const [value, setValue] = useState("");
  return (
    <SuggestField
      id="department"
      label="Department"
      options={DEPARTMENTS}
      listLabel="Departments"
      value={value}
      onChange={setValue}
    />
  );
}

afterEach(cleanup);

describe("SuggestField", () => {
  it("opens the full list on focus and narrows it as you type", () => {
    render(<Harness />);
    const input = screen.getByRole("combobox", { name: "Department" });
    fireEvent.focus(input);
    expect(screen.getAllByRole("option")).toHaveLength(DEPARTMENTS.length);
    fireEvent.change(input, { target: { value: "cse" } });
    expect(screen.getAllByRole("option")[0].textContent).toBe(
      "Computer Science and Engineering",
    );
  });

  it("picks an option with the keyboard", () => {
    render(<Harness />);
    const input = screen.getByRole("combobox", { name: "Department" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "mech" } });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect((input as HTMLInputElement).value).toBe("Mechanical Engineering");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("keeps text that isn't in the list", () => {
    render(<Harness />);
    const input = screen.getByRole("combobox", { name: "Department" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Marine Biology" } });
    fireEvent.blur(input);
    expect((input as HTMLInputElement).value).toBe("Marine Biology");
  });
});
