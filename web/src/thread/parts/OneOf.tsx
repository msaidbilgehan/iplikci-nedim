// One of a few, side by side: real radio buttons, so the arrow keys move between them.

import { useId } from "react";

interface OneOfProps<T extends string> {
  label: string; // the question, for those who do not see the choice's place
  value: T;
  options: ReadonlyArray<readonly [value: T, text: string]>;
  onPick: (value: T) => void;
}

export function OneOf<T extends string>({ label, value, options, onPick }: OneOfProps<T>) {
  const name = useId();
  return (
    <fieldset className="oneof">
      <legend className="sr">{label}</legend>
      {options.map(([key, text]) => (
        <label key={key}>
          <input type="radio" name={name} checked={value === key} onChange={() => onPick(key)} />
          <span>{text}</span>
        </label>
      ))}
    </fieldset>
  );
}
