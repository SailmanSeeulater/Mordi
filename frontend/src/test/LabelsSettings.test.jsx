import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LabelsSettings from '../components/LabelsSettings';
import LabelPill from '../components/LabelPill';
import useLabels, { resetLabelsCache } from '../hooks/useLabels';
import { currentLabel } from '../lib/labels';
import client from '../api/client';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const work = { id: 12, name: 'Work', color: 'blue' };
const health = { id: 3, name: 'Health', color: 'green' };

const panel = () => screen.getByRole('region', { name: 'Labels' });
const rows = () => within(within(panel()).getByRole('list')).getAllByRole('listitem');

/** Something already on screen that carries a label, as a row in Lately does. */
function Item({ label }) {
  const { labels, loadState } = useLabels();
  const now = currentLabel(label, loadState === 'ready' ? labels : null);
  return <p data-testid="item">Sent the invoice {now && <LabelPill label={now} />}</p>;
}

describe('LabelsSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    resetLabelsCache();
    client.get.mockResolvedValue({ data: [work, health] });
  });

  it('lists each label as its pill, with Edit and Delete, and how many there are', async () => {
    render(<LabelsSettings />);

    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => row.querySelector('.label-pill').textContent)).toEqual(['Label: Health', 'Label: Work']);
    expect(within(rows()[1]).getByRole('button', { name: 'Edit Work' })).toBeInTheDocument();
    expect(within(rows()[1]).getByRole('button', { name: 'Delete Work' })).toBeInTheDocument();
    expect(within(panel()).getByText('2 of 30')).toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'New label' })).toBeEnabled();
  });

  it('renames a label in place, and the new name shows on what is already on screen', async () => {
    client.put.mockImplementation((url, body) => Promise.resolve({ data: { ...work, ...body } }));
    render(
      <>
        <LabelsSettings />
        <Item label={work} />
      </>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Work' }));

    const form = screen.getByRole('group', { name: 'Edit Work' });
    const name = within(form).getByLabelText('Name');
    expect(name).toHaveValue('Work');
    expect(name).toHaveFocus();
    expect(within(form).getByRole('radio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'true');

    await userEvent.clear(name);
    await userEvent.type(name, 'Job{Enter}');

    await waitFor(() => expect(client.put).toHaveBeenCalledWith('/api/labels/12', { name: 'Job', color: 'blue' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: /^Edit/ })).not.toBeInTheDocument());
    expect(rows().map((row) => row.querySelector('.label-pill').textContent)).toEqual(['Label: Health', 'Label: Job']);
    expect(screen.getByTestId('item')).toHaveTextContent('Sent the invoice Label: Job');
    // Focus goes back to the row's Edit.
    expect(screen.getByRole('button', { name: 'Edit Job' })).toHaveFocus();
  });

  it('changes a label’s colour', async () => {
    client.put.mockImplementation((url, body) => Promise.resolve({ data: { ...health, ...body } }));
    render(<LabelsSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Health' }));
    const form = screen.getByRole('group', { name: 'Edit Health' });

    await userEvent.click(within(form).getByRole('radio', { name: 'Purple' }));
    await userEvent.click(within(form).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(client.put).toHaveBeenCalledWith('/api/labels/3', { name: 'Health', color: 'purple' }));
    await waitFor(() => expect(rows()[0].querySelector('.label-pill').style.getPropertyValue('--label')).toBe('#8B6BD1'));
  });

  it('shows what the server said when a rename is refused, and puts the label back', async () => {
    client.put.mockRejectedValue({ response: { status: 400, data: { error: 'You already have a label called Health' } } });
    render(<LabelsSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Work' }));
    const name = screen.getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'health{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('You already have a label called Health');
    // Still open to change; nothing else in the list was renamed.
    expect(name).toHaveValue('health');
    expect(rows()[0].querySelector('.label-pill')).toHaveTextContent('Health');
  });

  it('leaves a label as it was on Cancel and on Escape', async () => {
    render(<LabelsSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Work' }));
    await userEvent.type(screen.getByLabelText('Name'), 'ing');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Edit Work' })).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Edit Work' })).not.toBeInTheDocument();
    expect(client.put).not.toHaveBeenCalled();
  });

  it('asks before deleting, saying items keep their text and lose the label', async () => {
    client.delete.mockResolvedValue({});
    render(
      <>
        <LabelsSettings />
        <Item label={work} />
      </>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Work' }));

    const dialog = screen.getByRole('dialog', { name: 'Delete label' });
    expect(dialog).toHaveTextContent('Delete “Work”?');
    expect(dialog).toHaveTextContent('Entries and to-dos that carry it keep their text and lose the label.');
    expect(client.delete).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete label' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(client.delete).toHaveBeenCalledWith('/api/labels/12');
    expect(rows()).toHaveLength(1);
    // The item on screen keeps its words and loses the pill.
    expect(screen.getByTestId('item')).toHaveTextContent(/^Sent the invoice\s*$/);
  });

  it('keeps the label when asked to, and when deleting fails', async () => {
    render(<LabelsSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Work' }));
    await userEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(client.delete).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(2);

    client.delete.mockRejectedValue(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: 'Delete Work' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete label' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t delete “Work”.');
    expect(rows()).toHaveLength(2);
  });

  it('adds a label from New label', async () => {
    const errands = { id: 20, name: 'Errands', color: 'red' };
    client.post.mockResolvedValue({ data: errands });
    render(<LabelsSettings />);
    await userEvent.click(await screen.findByRole('button', { name: 'New label' }));

    const form = screen.getByRole('group', { name: 'New label' });
    expect(within(form).getByLabelText('Name')).toHaveFocus();
    await userEvent.type(within(form).getByLabelText('Name'), 'Errands');
    await userEvent.click(within(form).getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(rows()).toHaveLength(3));
    // Red: the first colour neither of the two has.
    expect(client.post).toHaveBeenCalledWith('/api/labels', { name: 'Errands', color: 'red' });
    expect(rows().map((row) => row.querySelector('.label-pill').textContent)).toEqual([
      'Label: Errands',
      'Label: Health',
      'Label: Work',
    ]);
    expect(screen.getByRole('button', { name: 'New label' })).toHaveFocus();
  });

  it('says there are none yet, with a way to make the first', async () => {
    client.get.mockResolvedValue({ data: [] });
    render(<LabelsSettings />);
    expect(await within(panel()).findByText('No labels yet. Make your first.')).toBeInTheDocument();
    expect(within(panel()).queryByRole('list')).not.toBeInTheDocument();
    expect(within(panel()).getByRole('button', { name: 'New label' })).toBeEnabled();
  });

  it('stops at thirty, and says how to make room', async () => {
    client.get.mockResolvedValue({
      data: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Label ${String(i + 1).padStart(2, '0')}`, color: 'gray' })),
    });
    render(<LabelsSettings />);
    const add = await within(panel()).findByRole('button', { name: 'New label' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('That’s 30 labels, the most you can have. Delete one to add another.');
    expect(within(panel()).getByText('30 of 30')).toBeInTheDocument();
  });

  it('offers to try again when the labels cannot be loaded', async () => {
    client.get.mockRejectedValueOnce(new Error('offline'));
    render(<LabelsSettings />);
    expect(await within(panel()).findByText('Couldn’t load your labels.')).toBeInTheDocument();
    expect(within(panel()).queryByRole('button', { name: 'New label' })).not.toBeInTheDocument();

    await userEvent.click(within(panel()).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });
});
