import { useState } from "react";
import { primaryButton } from "../components/button";

const GROUPS = [
  { id: "woman", label: "Woman", note: "Not pregnant" },
  { id: "man", label: "Man" },
  {
    id: "pregnant",
    label: "Pregnant woman",
    question: "Which trimester?",
    options: [
      ["pregnant_t1", "1st (up to week 13)"],
      ["pregnant_t2", "2nd (weeks 14–27)"],
      ["pregnant_t3", "3rd (week 28 onwards)"],
    ],
  },
  {
    id: "child",
    label: "Child",
    note: "6 months to 14 years",
    question: "How old is the child?",
    options: [
      ["child_6_23m", "6–23 months"],
      ["child_24_59m", "2–4 years"],
      ["child_5_11y", "5–11 years"],
      ["child_12_14y", "12–14 years"],
    ],
  },
] as {
  id: string;
  label: string;
  note?: string;
  question?: string;
  options?: [string, string][];
}[];

const groupOf = (population: string) =>
  GROUPS.find(
    (g) => g.id === population || g.options?.some(([id]) => id === population),
  );

const option =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-line bg-card px-4 py-3 hover:border-action has-checked:border-action has-checked:ring-1 has-checked:ring-action";

export function WhoStep({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (population: string) => void;
}) {
  const [groupId, setGroupId] = useState(groupOf(initial)?.id ?? "");
  const [detail, setDetail] = useState(initial);
  const group = GROUPS.find((g) => g.id === groupId);
  const population = group?.options ? detail : groupId;

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        onDone(population);
      }}
    >
      <fieldset>
        <legend className="text-muted">
          What counts as low haemoglobin depends on age, sex and pregnancy.
        </legend>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <label key={g.id} className={option}>
              <input
                type="radio"
                name="group"
                required
                checked={groupId === g.id}
                onChange={() => {
                  setGroupId(g.id);
                  setDetail("");
                }}
                className="size-5 accent-action"
              />
              <span>
                <span className="block font-medium">{g.label}</span>
                {g.note && <span className="text-sm text-muted">{g.note}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {group?.options && (
        <>
          <fieldset>
            <legend className="font-medium">{group.question}</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {group.options.map(([id, label]) => (
                <label key={id} className={option}>
                  <input
                    type="radio"
                    name="detail"
                    required
                    checked={detail === id}
                    onChange={() => setDetail(id)}
                    className="size-5 accent-action"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
            HemaVision hasn’t been tested on{" "}
            {group.id === "child" ? "children" : "pregnant women"}. It may still
            flag possible anaemia, but it will never say “no sign”. A blood test
            is the better choice.
          </p>
        </>
      )}

      <button type="submit" className={`${primaryButton} w-full sm:w-auto`}>
        Continue
      </button>
    </form>
  );
}
