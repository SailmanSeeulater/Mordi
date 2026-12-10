import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TodoList from '../components/TodoList';
import { resetLabelsCache } from '../hooks/useLabels';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const trip = {
  id: 7,
  text: 'Plan the trip',
  done: false,
  createdAt: '2026-11-19T09:00:00',
  steps: [
    { id: 'a', text: 'Book flights', done: true },
    { id: 'b', text: 'Find a hotel', done: false },
  ],
};
const shoes = { id: 8, text: 'Buy new running shoes', done: false, createdAt: '2026-11-19T10:00:00', steps: [] };

describe('TodoList steps', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.get.mockResolvedValue({ data: [trip, shoes] });
    client.put.mockImplementation((url, body) => Promise.resolve({ data: body }));
  });

  it('shows a to-do with steps as a ring with its count, and its steps under it', async () => {
    render(<TodoList />);

    const row = await screen.findByRole('checkbox', { name: /Plan the trip/ });
    expect(row).toHaveAccessibleDescription('1 of 2 steps done');
    const steps = screen.getByRole('list', { name: 'Steps of Plan the trip' });
    expect(within(steps).getByRole('checkbox', { name: 'Book flights' })).toHaveAttribute('aria-checked', 'true');
    expect(within(steps).getByRole('checkbox', { name: 'Find a hotel' })).toHaveAttribute('aria-checked', 'false');
  });

  it('finishes the to-do when its last step is ticked, in one request', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Find a hotel' }));

    expect(client.put).toHaveBeenCalledTimes(1);
    const [url, body] = client.put.mock.calls[0];
    expect(url).toBe('/api/todos/7');
    expect(body.done).toBe(true);
    expect(body.completedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.steps.map((s) => s.done)).toEqual([true, true]);
    expect(screen.getByRole('checkbox', { name: /Plan the trip/ })).toHaveAttribute('aria-checked', 'true');
    // A finished to-do folds its steps away.
    expect(screen.queryByRole('list', { name: 'Steps of Plan the trip' })).not.toBeInTheDocument();
  });

  it('adds a step from the row, keeping the line open for the next', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Add a step to Buy new running shoes' }));
    const field = screen.getByLabelText('New step for Buy new running shoes');
    await userEvent.type(field, 'Measure my feet{Enter}');

    const [url, body] = client.put.mock.calls[0];
    expect(url).toBe('/api/todos/8');
    expect(body).toEqual({ steps: [{ id: expect.any(String), text: 'Measure my feet', done: false }] });
    expect(await screen.findByRole('checkbox', { name: 'Measure my feet' })).toBeInTheDocument();
    expect(field).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: /Buy new running shoes/ })).toHaveAccessibleDescription('0 of 1 steps done');
  });

  it('ticking the to-do ticks its steps, and a plain one sends no steps', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('checkbox', { name: /Plan the trip/ }));
    expect(client.put.mock.calls[0][1].steps.map((s) => s.done)).toEqual([true, true]);

    await userEvent.click(screen.getByRole('checkbox', { name: /Buy new running shoes/ }));
    expect(client.put.mock.calls[1][1]).not.toHaveProperty('steps');
  });

  it('removes a step', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Remove step: Book flights' }));

    expect(client.put).toHaveBeenCalledWith('/api/todos/7', { steps: [{ id: 'b', text: 'Find a hotel', done: false }] });
    expect(screen.queryByRole('checkbox', { name: 'Book flights' })).not.toBeInTheDocument();
  });
});

describe('TodoList priority', () => {
  const dentist = { ...shoes, id: 9, text: 'Book the dentist', createdAt: '2026-11-19T11:00:00', priority: 'high' };
  const names = () => screen.getAllByRole('checkbox').map((row) => row.textContent);

  beforeEach(() => {
    vi.clearAllMocks();
    client.get.mockResolvedValue({ data: [shoes, dentist] });
    client.put.mockImplementation((url, body) => Promise.resolve({ data: body }));
  });

  it('shows the tag on a to-do that has one, a flag on one without, and the tagged one first', async () => {
    render(<TodoList />);

    expect(await screen.findByRole('button', { name: 'Priority for Book the dentist: High' })).toHaveTextContent('High');
    expect(screen.getByRole('button', { name: 'Priority for Buy new running shoes: None' })).toHaveTextContent('');
    expect(names()).toEqual(['Book the dentist', 'Buy new running shoes']);
  });

  it('sets one from the menu, and the list re-sorts around it', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Priority for Buy new running shoes: None' }));
    const menu = screen.getByRole('menu', { name: 'Buy new running shoes' });
    expect(within(menu).getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([
      'Low',
      'Mid',
      'High',
      'Now',
      'None',
    ]);
    expect(within(menu).getByRole('menuitemradio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(menu).getByRole('menuitemradio', { name: 'Now' }));

    expect(client.put).toHaveBeenCalledWith('/api/todos/8', { priority: 'now' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    const tag = screen.getByRole('button', { name: 'Priority for Buy new running shoes: Now' });
    expect(tag).toHaveTextContent('Now');
    expect(tag).toHaveFocus();
    expect(names()).toEqual(['Buy new running shoes', 'Book the dentist']);
  });

  it('takes it off with None, sending "none"', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Priority for Book the dentist: High' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'None' }));

    expect(client.put).toHaveBeenCalledWith('/api/todos/9', { priority: 'none' });
    expect(screen.getByRole('button', { name: 'Priority for Book the dentist: None' })).toBeInTheDocument();
    // Untagged again, it goes back among the others by age.
    expect(names()).toEqual(['Buy new running shoes', 'Book the dentist']);
  });

  it('works from the keyboard: Enter opens it on the tag it has, arrows move, Enter picks', async () => {
    render(<TodoList />);

    const tag = await screen.findByRole('button', { name: 'Priority for Book the dentist: High' });
    tag.focus();
    await userEvent.keyboard('{Enter}');
    expect(tag).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'High' })).toHaveFocus();

    await userEvent.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitemradio', { name: 'Mid' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    expect(client.put).toHaveBeenCalledWith('/api/todos/9', { priority: 'mid' });
    expect(screen.getByRole('button', { name: 'Priority for Book the dentist: Mid' })).toHaveFocus();
  });

  it('closes on Escape without changing anything, and hands focus back', async () => {
    render(<TodoList />);

    const flag = await screen.findByRole('button', { name: 'Priority for Buy new running shoes: None' });
    await userEvent.click(flag);
    // Nothing set yet: it starts on the first.
    expect(screen.getByRole('menuitemradio', { name: 'Low' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(flag).toHaveFocus();
    expect(flag).toHaveAttribute('aria-expanded', 'false');
    expect(client.put).not.toHaveBeenCalled();
  });

  it('picking the tag it already has sends nothing', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Priority for Book the dentist: High' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'High' }));

    expect(client.put).not.toHaveBeenCalled();
  });

  it('puts the tag back and says so when it cannot be saved', async () => {
    client.put.mockRejectedValue(new Error('offline'));
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Priority for Book the dentist: High' }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Low' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t change the priority. Try again.');
    expect(screen.getByRole('button', { name: 'Priority for Book the dentist: High' })).toBeInTheDocument();
    expect(names()).toEqual(['Book the dentist', 'Buy new running shoes']);
  });

  it('keeps the tag on a finished to-do', async () => {
    client.get.mockResolvedValue({ data: [{ ...dentist, done: true }, shoes] });
    render(<TodoList />);

    expect(await screen.findByRole('button', { name: 'Priority for Book the dentist: High' })).toHaveTextContent('High');
    // Done ones still come last, whatever their tag.
    expect(names()).toEqual(['Buy new running shoes', 'Book the dentist']);
  });
});

describe('TodoList editing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client.get.mockResolvedValue({ data: [trip, shoes] });
    client.put.mockImplementation((url, body) => Promise.resolve({ data: body }));
  });

  const edit = async (text) => {
    await userEvent.click(await screen.findByRole('button', { name: `Edit: ${text}` }));
    return screen.getByRole('textbox', { name: `New text for ${text}` });
  };

  it('opens a field on the pencil, focused with the words selected, and Enter saves', async () => {
    render(<TodoList />);

    const field = await edit('Buy new running shoes');
    expect(field).toHaveFocus();
    expect(field).toHaveValue('Buy new running shoes');
    expect(field).toHaveAttribute('maxlength', '200');
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Buy new running shoes'.length]);
    // Typing replaces what is selected.
    await userEvent.keyboard('  Buy trail shoes {Enter}');

    expect(client.put).toHaveBeenCalledTimes(1);
    expect(client.put).toHaveBeenCalledWith('/api/todos/8', { text: 'Buy trail shoes' });
    expect(screen.queryByRole('textbox', { name: /New text for/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Buy trail shoes' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Edit: Buy trail shoes' })).toHaveFocus();
  });

  it('puts the words back on Escape', async () => {
    render(<TodoList />);

    const field = await edit('Buy new running shoes');
    await userEvent.keyboard('Something else{Escape}');

    expect(field).not.toBeInTheDocument();
    expect(client.put).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Buy new running shoes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit: Buy new running shoes' })).toHaveFocus();
  });

  it('saves on leaving the field', async () => {
    render(<TodoList />);

    await edit('Buy new running shoes');
    await userEvent.keyboard('Buy trail shoes');
    await userEvent.click(screen.getByLabelText('New to-do'));

    expect(client.put).toHaveBeenCalledTimes(1);
    expect(client.put).toHaveBeenCalledWith('/api/todos/8', { text: 'Buy trail shoes' });
    expect(screen.getByRole('checkbox', { name: 'Buy trail shoes' })).toBeInTheDocument();
  });

  it('changes nothing for blank or unchanged words', async () => {
    render(<TodoList />);

    await edit('Buy new running shoes');
    await userEvent.keyboard('   {Enter}');
    await edit('Buy new running shoes');
    await userEvent.keyboard('Buy new running shoes {Enter}');

    expect(client.put).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'Buy new running shoes' })).toBeInTheDocument();
  });

  it('opens from Edit in the tag’s menu too, keeping steps and tick as they were', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Priority for Plan the trip: None' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const field = screen.getByRole('textbox', { name: 'New text for Plan the trip' });
    expect(field).toHaveFocus();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await userEvent.keyboard('Plan the big trip{Enter}');

    expect(client.put).toHaveBeenCalledTimes(1);
    expect(client.put).toHaveBeenCalledWith('/api/todos/7', { text: 'Plan the big trip' });
    expect(screen.getByRole('checkbox', { name: /Plan the big trip/ })).toHaveAccessibleDescription('1 of 2 steps done');
    expect(screen.getByRole('button', { name: 'Priority for Plan the big trip: None' })).toHaveFocus();
  });

  it('lets a finished to-do be edited, and leaves it finished', async () => {
    client.get.mockResolvedValue({ data: [{ ...shoes, done: true, completedOn: '2026-11-19' }] });
    render(<TodoList />);

    await edit('Buy new running shoes');
    await userEvent.keyboard('Buy trail shoes{Enter}');

    expect(client.put).toHaveBeenCalledWith('/api/todos/8', { text: 'Buy trail shoes' });
    expect(screen.getByRole('checkbox', { name: 'Buy trail shoes' })).toHaveAttribute('aria-checked', 'true');
  });

  it('a click on the words still ticks the to-do, and opens no field', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByText('Buy new running shoes'));

    expect(client.put).toHaveBeenCalledTimes(1);
    expect(client.put.mock.calls[0][1].done).toBe(true);
    expect(screen.queryByRole('textbox', { name: /New text for/ })).not.toBeInTheDocument();
  });

  it('puts the old words back and says so when it cannot be saved', async () => {
    client.put.mockRejectedValue(new Error('offline'));
    render(<TodoList />);

    await edit('Buy new running shoes');
    await userEvent.keyboard('Buy trail shoes{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save that change. Try again.');
    expect(screen.getByRole('checkbox', { name: 'Buy new running shoes' })).toBeInTheDocument();
  });
});

describe('TodoList labels', () => {
  const work = { id: 12, name: 'Work', color: 'blue' };
  const health = { id: 3, name: 'Health', color: 'green' };
  const dentist = { ...shoes, id: 9, text: 'Book the dentist', createdAt: '2026-11-19T11:00:00', priority: 'high', label: health };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetLabelsCache();
    client.get.mockImplementation((url) =>
      Promise.resolve({ data: url === '/api/labels' ? [work, health] : [shoes, dentist] }),
    );
    client.put.mockImplementation((url, body) => Promise.resolve({ data: body }));
  });

  const row = (text) => screen.getByRole('checkbox', { name: new RegExp(text) }).closest('.todo__row');

  it('shows a to-do’s label as a pill beside its priority tag, and none on a to-do without one', async () => {
    render(<TodoList />);

    const pill = await screen.findByRole('button', { name: 'Label for Book the dentist: Health' });
    expect(within(pill).getByText('Health')).toHaveClass('label-pill');
    // Straight before the priority tag in the row, and never the tag's own look.
    const tag = screen.getByRole('button', { name: 'Priority for Book the dentist: High' });
    expect(pill.nextElementSibling).toBe(tag);
    expect(within(pill).getByText('Health')).not.toHaveClass('todo__tag');
    expect(within(row('Buy new running shoes')).queryByRole('button', { name: /^Label for/ })).not.toBeInTheDocument();
    // The words stay the to-do's name: the pill is not part of the checkbox.
    expect(screen.getByRole('checkbox', { name: 'Book the dentist' })).toBeInTheDocument();
  });

  it('adds Label… to the row’s menu, which opens the picker and sets the label', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Priority for Buy new running shoes: None' }));
    const menu = screen.getByRole('menu', { name: 'Buy new running shoes' });
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Label…', 'Edit']);
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Label…' }));

    const picker = await screen.findByRole('menu', { name: 'Label for Buy new running shoes' });
    expect(screen.queryByRole('menu', { name: 'Buy new running shoes' })).not.toBeInTheDocument();
    await userEvent.click(within(picker).getByRole('menuitemradio', { name: 'Work' }));

    expect(client.put).toHaveBeenCalledTimes(1);
    expect(client.put).toHaveBeenCalledWith('/api/todos/8/label', { labelId: 12 });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Label for Buy new running shoes: Work' })).toHaveTextContent('Work');
    // Focus comes back to the button the menu hung from.
    expect(screen.getByRole('button', { name: 'Priority for Buy new running shoes: None' })).toHaveFocus();
  });

  it('changes the label from its pill, and takes it off with None', async () => {
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Label for Book the dentist: Health' }));
    const picker = await screen.findByRole('menu', { name: 'Label for Book the dentist' });
    expect(within(picker).getByRole('menuitemradio', { name: 'Health' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(picker).getByRole('menuitemradio', { name: 'Work' }));
    expect(client.put).toHaveBeenLastCalledWith('/api/todos/9/label', { labelId: 12 });

    await userEvent.click(screen.getByRole('button', { name: 'Label for Book the dentist: Work' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'None' }));
    expect(client.put).toHaveBeenLastCalledWith('/api/todos/9/label', { labelId: null });
    expect(screen.queryByRole('button', { name: /^Label for Book the dentist/ })).not.toBeInTheDocument();
    // The priority tag is untouched by any of it.
    expect(screen.getByRole('button', { name: 'Priority for Book the dentist: High' })).toBeInTheDocument();
  });

  it('picking the label it already has sends nothing', async () => {
    render(<TodoList />);
    await userEvent.click(await screen.findByRole('button', { name: 'Label for Book the dentist: Health' }));
    await userEvent.keyboard('{Enter}');
    expect(client.put).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Label for Book the dentist: Health' })).toHaveFocus();
  });

  it('puts the label back and says so when it cannot be saved', async () => {
    client.put.mockRejectedValue(new Error('offline'));
    render(<TodoList />);

    await userEvent.click(await screen.findByRole('button', { name: 'Label for Book the dentist: Health' }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Work' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t change the label. Try again.');
    expect(screen.getByRole('button', { name: 'Label for Book the dentist: Health' })).toBeInTheDocument();
  });

  it('shows a label as it reads now, and drops one that was deleted', async () => {
    client.get.mockImplementation((url) =>
      Promise.resolve({
        data:
          url === '/api/labels'
            ? [{ id: 3, name: 'Body', color: 'red' }]
            : [dentist, { ...shoes, label: { id: 99, name: 'Gone', color: 'gray' } }],
      }),
    );
    render(<TodoList />);

    expect(await screen.findByRole('button', { name: 'Label for Book the dentist: Body' })).toBeInTheDocument();
    expect(screen.queryByText('Health')).not.toBeInTheDocument();
    expect(screen.queryByText('Gone')).not.toBeInTheDocument();
  });

  it('keeps the label on a finished to-do', async () => {
    client.get.mockImplementation((url) =>
      Promise.resolve({ data: url === '/api/labels' ? [work, health] : [{ ...dentist, done: true }] }),
    );
    render(<TodoList />);
    expect(await screen.findByRole('button', { name: 'Label for Book the dentist: Health' })).toBeInTheDocument();
  });

  it('closes the picker when the tag it hangs from is pressed again', async () => {
    render(<TodoList />);
    const tag = await screen.findByRole('button', { name: 'Priority for Buy new running shoes: None' });
    await userEvent.click(tag);
    await userEvent.click(screen.getByRole('menuitem', { name: 'Label…' }));
    await screen.findByRole('menu', { name: 'Label for Buy new running shoes' });

    await userEvent.click(tag);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
