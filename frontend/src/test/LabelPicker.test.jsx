import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LabelButton, LabelField } from '../components/LabelPicker';
import { resetLabelsCache } from '../hooks/useLabels';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const work = { id: 12, name: 'Work', color: 'blue' };
const health = { id: 3, name: 'Health', color: 'green' };

/** A button that holds the choice, as a row or a form would. */
function Harness({ initial = null, onPick = () => {} }) {
  const [label, setLabel] = useState(initial);
  return (
    <div data-theme="sorbet">
      <LabelButton
        label={label}
        what="Ran 3 miles"
        onPick={(next) => {
          setLabel(next);
          onPick(next);
        }}
      />
      <button type="button">After</button>
    </div>
  );
}

const trigger = () => screen.getByRole('button', { name: /^Label for Ran 3 miles/ });
const open = async () => {
  await userEvent.click(trigger());
  return screen.findByRole('menu', { name: 'Label for Ran 3 miles' });
};

describe('LabelPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetLabelsCache();
    client.get.mockResolvedValue({ data: [work, health] });
  });

  it('is a tag with no label yet, named for what it labels', () => {
    render(<Harness />);
    expect(trigger()).toHaveAccessibleName('Label for Ran 3 miles: None');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('lists the person’s labels by name, then New label, with no None while nothing is set', async () => {
    render(<Harness />);
    const menu = await open();

    expect(within(menu).getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual(['Health', 'Work']);
    expect(within(menu).queryByRole('menuitem', { name: 'None' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('separator')).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'New label…' })).toBeInTheDocument();
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    // Drawn in the themed element, where the theme's colours are.
    expect(menu.parentElement).toHaveAttribute('data-theme', 'sorbet');
  });

  it('picks a label, shows its pill on the button, and hands focus back', async () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const menu = await open();

    await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Work' }));

    expect(onPick).toHaveBeenCalledWith(work);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger()).toHaveAccessibleName('Label for Ran 3 miles: Work');
    expect(trigger()).toHaveTextContent('Work');
    expect(trigger()).toHaveFocus();
  });

  it('ticks the one in use, starts on it, and offers None to take it off', async () => {
    const onPick = vi.fn();
    render(<Harness initial={work} onPick={onPick} />);
    const menu = await open();

    const current = within(menu).getByRole('menuitemradio', { name: 'Work' });
    expect(current).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemradio', { name: 'Health' })).toHaveAttribute('aria-checked', 'false');
    // Enter straight away changes nothing.
    expect(current).toHaveFocus();

    await userEvent.click(within(menu).getByRole('menuitem', { name: 'None' }));
    expect(onPick).toHaveBeenCalledWith(null);
    expect(trigger()).toHaveAccessibleName('Label for Ran 3 miles: None');
  });

  it('is walked with the arrows, picked with Enter, and closed with Escape', async () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const menu = await open();
    const items = [...menu.querySelectorAll('button')];

    // Opens on the first label.
    expect(items[0]).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(menu).getByRole('menuitemradio', { name: 'Work' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(within(menu).getByRole('menuitem', { name: 'New label…' })).toHaveFocus();
    // Wraps round.
    await userEvent.keyboard('{ArrowDown}');
    expect(items[0]).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(items[items.length - 1]).toHaveFocus();
    await userEvent.keyboard('{Home}{ArrowUp}{ArrowUp}');
    expect(within(menu).getByRole('menuitemradio', { name: 'Work' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    expect(onPick).not.toHaveBeenCalled();

    // And Enter picks.
    await userEvent.keyboard('{Enter}');
    await screen.findByRole('menu');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onPick).toHaveBeenCalledWith(work);
    expect(trigger()).toHaveFocus();
  });

  it('closes on Tab, and Tab carries on from the button', async () => {
    render(<Harness />);
    await open();
    await userEvent.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'After' })).toHaveFocus();
  });

  it('closes when anywhere else is pressed, and when the button is pressed again', async () => {
    render(<Harness />);
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'After' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await open();
    await userEvent.click(trigger());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('makes a label from New label… and selects it straight away', async () => {
    const onPick = vi.fn();
    const errands = { id: 20, name: 'Errands', color: 'teal' };
    client.post.mockResolvedValue({ data: errands });
    render(<Harness onPick={onPick} />);
    const menu = await open();

    await userEvent.click(within(menu).getByRole('menuitem', { name: 'New label…' }));

    const form = screen.getByRole('dialog', { name: 'New label' });
    const name = within(form).getByLabelText('Name');
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute('maxlength', '24');

    // The nine colours, one of them chosen already: the first not in use.
    const swatches = within(within(form).getByRole('radiogroup', { name: 'Colour' })).getAllByRole('radio');
    expect(swatches.map((s) => s.getAttribute('aria-label'))).toEqual([
      'Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Gray',
    ]);
    expect(swatches.filter((s) => s.getAttribute('aria-checked') === 'true').map((s) => s.getAttribute('aria-label')))
      .toEqual(['Red']);

    await userEvent.type(name, 'Errands');
    await userEvent.click(within(form).getByRole('radio', { name: 'Teal' }));
    expect(within(form).getByRole('radio', { name: 'Teal' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(onPick).toHaveBeenCalledWith(errands));
    expect(client.post).toHaveBeenCalledWith('/api/labels', { name: 'Errands', color: 'teal' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger()).toHaveAccessibleName('Label for Ran 3 miles: Errands');
    expect(trigger()).toHaveFocus();
  });

  it('creates on Enter in the name, and moves the colour with the arrow keys', async () => {
    client.post.mockResolvedValue({ data: { id: 21, name: 'Home', color: 'orange' } });
    render(<Harness />);
    const menu = await open();
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'New label…' }));
    const form = screen.getByRole('dialog', { name: 'New label' });

    // Tab from the name lands on the chosen swatch, the group's one stop.
    await userEvent.tab();
    expect(within(form).getByRole('radio', { name: 'Red' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(within(form).getByRole('radio', { name: 'Orange' })).toHaveFocus();
    expect(within(form).getByRole('radio', { name: 'Orange' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(within(form).getByRole('radio', { name: 'Gray' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.keyboard('{Home}{ArrowRight}');

    await userEvent.type(within(form).getByLabelText('Name'), 'Home{Enter}');
    await waitFor(() => expect(client.post).toHaveBeenCalledWith('/api/labels', { name: 'Home', color: 'orange' }));
  });

  it('creates on Enter on a colour too, once the name is typed and the colour picked', async () => {
    client.post.mockResolvedValue({ data: { id: 22, name: 'Work', color: 'blue' } });
    render(<Harness />);
    const menu = await open();
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'New label…' }));
    const form = screen.getByRole('dialog', { name: 'New label' });

    await userEvent.type(within(form).getByLabelText('Name'), 'Work');
    await userEvent.click(within(form).getByRole('radio', { name: 'Blue' }));
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(client.post).toHaveBeenCalledWith('/api/labels', { name: 'Work', color: 'blue' }));
  });

  it('keeps Tab inside the form, goes Back to the list, and closes on Escape', async () => {
    render(<Harness />);
    const menu = await open();
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'New label…' }));
    const form = screen.getByRole('dialog', { name: 'New label' });

    // Name, the chosen swatch, Back, Create, and round to the name again.
    await userEvent.tab();
    await userEvent.tab();
    expect(within(form).getByRole('button', { name: 'Back' })).toHaveFocus();
    await userEvent.tab();
    expect(within(form).getByRole('button', { name: 'Create' })).toHaveFocus();
    await userEvent.tab();
    expect(within(form).getByLabelText('Name')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(within(form).getByRole('button', { name: 'Create' })).toHaveFocus();

    await userEvent.click(within(form).getByRole('button', { name: 'Back' }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('menuitem', { name: 'New label…' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it('shows what the server said when a label is refused, and asks for a name when there is none', async () => {
    client.post.mockRejectedValue({ response: { status: 400, data: { error: 'You already have a label called Work' } } });
    render(<Harness />);
    const menu = await open();
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'New label…' }));
    const form = screen.getByRole('dialog', { name: 'New label' });

    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));
    expect(within(form).getByRole('alert')).toHaveTextContent('Give the label a name.');
    expect(client.post).not.toHaveBeenCalled();

    await userEvent.type(within(form).getByLabelText('Name'), 'work');
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('You already have a label called Work');
    // Still open, with the name there to change.
    expect(within(form).getByLabelText('Name')).toHaveValue('work');
  });

  it('opens straight on the form when there are no labels yet', async () => {
    client.get.mockResolvedValue({ data: [] });
    const first = { id: 1, name: 'Work', color: 'red' };
    client.post.mockResolvedValue({ data: first });
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    await userEvent.click(trigger());

    const form = await screen.findByRole('dialog', { name: 'New label' });
    expect(within(form).getByText('No labels yet. Make your first.')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // Nothing to go back to.
    expect(within(form).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    await waitFor(() => expect(within(form).getByLabelText('Name')).toHaveFocus());

    await userEvent.type(within(form).getByLabelText('Name'), 'Work{Enter}');
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(first));
  });

  it('says so in place of New label once there are thirty', async () => {
    const thirty = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Label ${String(i + 1).padStart(2, '0')}`, color: 'gray' }));
    client.get.mockResolvedValue({ data: thirty });
    render(<Harness />);
    const menu = await open();

    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(30);
    expect(within(menu).queryByRole('menuitem', { name: 'New label…' })).not.toBeInTheDocument();
    expect(within(menu).getByText(/30 labels, the most you can have/)).toBeInTheDocument();
  });

  it('offers to try again when the labels cannot be loaded', async () => {
    client.get.mockRejectedValueOnce(new Error('offline'));
    render(<Harness />);
    await userEvent.click(trigger());

    expect(await screen.findByText('Couldn’t load your labels.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('menuitemradio', { name: 'Work' })).toBeInTheDocument();
  });

  it('never lets a key or a click in the picker reach the form it was opened from', async () => {
    const onSubmit = vi.fn((e) => e.preventDefault());
    const onKeyDown = vi.fn();
    const onClick = vi.fn();
    render(
      <form onSubmit={onSubmit} onKeyDown={onKeyDown} onClick={onClick}>
        <LabelButton label={null} what="the next entry" onPick={() => {}} />
        <input aria-label="Entry" />
      </form>,
    );
    await userEvent.click(screen.getByRole('button', { name: /^Label for the next entry/ }));
    onClick.mockClear();
    const menu = await screen.findByRole('menu');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'New label…' }));
    await userEvent.type(screen.getByLabelText('Name'), 'x{Enter}');

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onKeyDown).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('as a form row, shows the choice or None and opens the same picker', async () => {
    function Row() {
      const [label, setLabel] = useState(null);
      return (
        <div>
          <span id="row-name">Label</span>
          <LabelField id="row" label={label} onPick={setLabel} labelledBy="row-name" />
        </div>
      );
    }
    render(<Row />);
    const field = screen.getByRole('button', { name: 'Label None' });

    await userEvent.click(field);
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Health' }));

    expect(screen.getByRole('button', { name: 'Label Health' })).toHaveFocus();
  });
});
