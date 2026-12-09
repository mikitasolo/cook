// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from '@/components/ui/Field';
import { Input, Textarea } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';

describe('Field', () => {
  it('names its control and describes it with help and error', () => {
    render(
      <Field label="Servings" help="How many people it feeds." error="Enter a number">
        <Input />
      </Field>
    );
    const input = screen.getByRole('textbox', { name: 'Servings' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('How many people it feeds. Enter a number');
  });

  it('is not invalid without an error, and wires a textarea and a select the same way', () => {
    render(
      <>
        <Field label="Notes">
          <Textarea />
        </Field>
        <Field label="Cookbook" help="Where it lives.">
          <Select>
            <option>Family</option>
          </Select>
        </Field>
      </>
    );
    expect(screen.getByRole('textbox', { name: 'Notes' })).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('combobox', { name: 'Cookbook' })).toHaveAccessibleDescription(
      'Where it lives.'
    );
  });
});
