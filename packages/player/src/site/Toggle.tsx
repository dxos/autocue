import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';

/** Two or more choices side by side, one of them chosen. */
export const Toggle = <Value extends string>({
  label,
  options,
  value,
  onChange,
  classNames = '',
}: {
  label: string;
  options: ReadonlyArray<readonly [value: Value, label: string]>;
  value: Value;
  onChange: (value: Value) => void;
  classNames?: string;
}) => (
  <ToggleGroup.Root
    type="single"
    value={value}
    onValueChange={(chosen) => {
      const option = options.find(([each]) => each === chosen);
      if (option) {
        onChange(option[0]);
      }
    }}
    aria-label={label}
    // An item's corners are 4px, and 3px of border and padding lie between them and these.
    classNames={`rounded-[7px] border border-separator p-0.5 [&_[data-state=on]]:bg-current-surface [&_[data-state=on]]:text-fg ${classNames}`}
  >
    {options.map(([each, text]) => (
      <ToggleGroup.Item key={each} value={each}>
        {text}
      </ToggleGroup.Item>
    ))}
  </ToggleGroup.Root>
);
