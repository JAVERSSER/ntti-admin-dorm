"use client";

import { useState } from "react";
import { Input, Select } from "@/components/ui/field";
import { useT } from "@/i18n/client";

/** Value of the "not in the list" choice. */
const OTHER = "__other__";

/**
 * Student name as a dropdown of the room's residents (Residents page). The last choice,
 * "Not in the list", shows a box to type the name, for someone not on the list yet.
 * Sends the name as `student_name`. Give it key={room} so it starts empty for a new room.
 */
export function StudentNameSelect({
  id,
  names,
  roomChosen,
  invalid,
  onChange,
}: {
  id: string;
  /** Residents of the chosen room. */
  names: string[];
  roomChosen: boolean;
  invalid?: boolean;
  /** The chosen or typed name. */
  onChange?: (name: string) => void;
}) {
  const t = useT();
  const [pick, setPick] = useState("");
  const [typed, setTyped] = useState("");
  // Nobody in this room on the list: typing is the only way.
  const typing = roomChosen && (names.length === 0 || pick === OTHER);

  return (
    <>
      {(!roomChosen || names.length > 0) && (
        <Select
          id={id}
          name={typing ? undefined : "student_name"}
          value={pick}
          invalid={invalid && !typing}
          onChange={(e) => {
            setPick(e.target.value);
            onChange?.(e.target.value === OTHER ? typed : e.target.value);
          }}
          required
          disabled={!roomChosen}
        >
          <option value="" disabled>{t(roomChosen ? "Choose a name" : "Choose a room first")}</option>
          {names.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
          <option value={OTHER}>{t("Not in the list — type the name")}</option>
        </Select>
      )}
      {typing && (
        <Input
          id={names.length ? `${id}-typed` : id}
          name="student_name"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            onChange?.(e.target.value);
          }}
          placeholder={t("Type the full name")}
          maxLength={120}
          autoComplete="off"
          autoFocus={names.length > 0}
          invalid={invalid}
          className={names.length ? "mt-2" : undefined}
          required
        />
      )}
    </>
  );
}
