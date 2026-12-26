import * as Select from '@radix-ui/react-select';
import { Icon } from './Icon.tsx';

/**
 * A dropdown that looks like the rest of the site, in place of the browser's own <select>: a field
 * with a chevron that opens a frosted list, with a tick on the one chosen. Built on Radix's Select
 * (the piece shadcn/ui is built on), so the keyboard, typing to jump and screen readers all work.
 */
export function Pick<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <Select.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <Select.Trigger className="pick" aria-label={label}>
        <Select.Value />
        <Select.Icon asChild>
          <i className="pick-chev" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content className="pick-list" position="popper" sideOffset={6} align="end">
          <Select.Viewport>
            {options.map((o) => (
              <Select.Item key={o.value} value={o.value} className="pick-item">
                <Select.ItemText>{o.label}</Select.ItemText>
                <Select.ItemIndicator className="pick-tick">
                  <Icon name="check" size="1em" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
