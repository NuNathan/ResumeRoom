"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button, cx } from "./ui";

const NEW = "__new_group__";

/**
 * Pick a skill group from the list. The last option, "New group…", swaps in a text field;
 * the new name becomes an option once added.
 */
export function GroupSelect({
  value,
  onChange,
  groups,
  id,
  small = false,
  className,
  ...aria
}: {
  value: string;
  onChange: (group: string) => void;
  groups: string[];
  id?: string;
  small?: boolean;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-label"?: string;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const options = value && !groups.includes(value) ? [...groups, value] : groups;
  const height = small ? "h-9 py-1 text-sm" : "";

  function commit() {
    const name = draft.trim();
    if (!name) return;
    const existing = options.find((g) => g.toLowerCase() === name.toLowerCase());
    onChange(existing ?? name);
    setAdding(false);
  }

  if (adding)
    return (
      <div className={cx("flex items-center gap-1.5", className)}>
        <input
          id={id}
          {...aria}
          autoFocus
          className={cx("field min-w-0 flex-1", height)}
          placeholder="New group name"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              e.preventDefault(); // keep the surrounding dialog open
              setAdding(false);
            }
          }}
        />
        <Button size="sm" className={small ? "h-9" : "h-10"} onClick={commit} disabled={!draft.trim()}>
          Add
        </Button>
        <Button size="sm" variant="ghost" className={small ? "h-9" : "h-10"} onClick={() => setAdding(false)}>
          Cancel
        </Button>
      </div>
    );

  return (
    <div className={cx("relative", className)}>
      <select
        id={id}
        {...aria}
        className={cx("field appearance-none pr-9", height)}
        value={value}
        onChange={(e) => {
          if (e.target.value === NEW) {
            setDraft("");
            setAdding(true);
          } else onChange(e.target.value);
        }}
      >
        {options.map((g) => (
          <option key={g} value={g}>
            {g}
          </option>
        ))}
        <option value={NEW}>New group…</option>
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-2"
        aria-hidden="true"
      />
    </div>
  );
}
