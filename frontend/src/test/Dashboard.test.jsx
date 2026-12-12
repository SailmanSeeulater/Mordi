import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../pages/Dashboard';
import { resetLabelsCache } from '../hooks/useLabels';
import client from '../api/client';

// --- Mocks ---------------------------------------------------------------

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

// The shell is the top bar and the rail: not what this is about, and it wants
// a router and a session of its own.
vi.mock('../components/AppShell', () => ({
  default: ({ children }) => <div>{children}</div>,
}));

// --- Helpers -------------------------------------------------------------

const TODAY = new Date(2026, 8, 16, 9, 0); // Wednesday
const TODAY_ISO = '2026-09-16';

const GOALS = [{ id: 1, title: 'Morning run', category: 'fitness', targetPerWeek: 3, frequency: 'weekly' }];
const entry = (id, logDate) => ({ id, goal: { id: 1 }, logDate, completed: true, note: 'Morning run' });

/** The week card's count, which is the number that counts up. */
const count = () => document.querySelector('.pass__count');

function loadWith(behaviors) {
  client.get.mockImplementation((url) =>
    Promise.resolve({ data: url === '/api/goals' ? GOALS : behaviors }),
  );
}

async function settle() {
  // Flush the fetches, then run the count-up to its end.
  await act(async () => {});
  await act(async () => {
    vi.advanceTimersByTime(600);
  });
}

/** A goal's ring, whatever it is saying just now. */
const ring = (title = 'Morning run') => screen.getByRole('button', { name: new RegExp(`^${title}\\s*\\d+ of \\d+ logged this week`) });

/** The box a ring opens, or null while it is closed. */
const ringBox = (title = 'Morning run') => screen.queryByRole('dialog', { name: `Log ${title}` });

/** One press on a ring: the first opens its box, the second logs. */
async function press(el) {
  fireEvent.click(el);
  await act(async () => {});
}

/** The two presses that log a goal from its ring with nothing added. */
async function logFromRing(title = 'Morning run') {
  await press(ring(title));
  await press(ring(title));
}

describe('Dashboard week count', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: TODAY });
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts up to the new total when a goal is logged from its ring, and pops while it does', async () => {
    loadWith([entry(10, '2026-09-14')]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();

    expect(count()).toHaveTextContent('1');
    expect(count().className).not.toContain('pass__count--pop');

    client.post.mockResolvedValue({ data: { id: 11 } });
    loadWith([entry(10, '2026-09-14'), entry(11, TODAY_ISO)]);

    await logFromRing();

    // The new total is not on screen yet: it is being counted to, with the pop
    // running on the figure.
    expect(count().className).toContain('pass__count--pop');
    expect(count()).toHaveTextContent('1');

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(count()).toHaveTextContent('2');
    expect(count().className).not.toContain('pass__count--pop');
  });

  it('counts the whole way when the total moves by more than one', async () => {
    loadWith([]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();
    expect(count()).toHaveTextContent('0');

    // Two entries land at once, as an undo or a second device can do.
    loadWith([entry(10, '2026-09-14'), entry(11, '2026-09-15'), entry(12, TODAY_ISO)]);
    client.post.mockResolvedValue({ data: { id: 12 } });
    await logFromRing();

    expect(count().className).toContain('pass__count--pop');
    await act(async () => {
      vi.advanceTimersByTime(80);
    });
    const midway = Number(count().textContent);
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(3);

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(count()).toHaveTextContent('3');
  });

  it('does not count on load when nothing has changed', async () => {
    loadWith([entry(10, '2026-09-14')]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await act(async () => {});

    // The week arriving is itself a change, so it counts from zero — but it
    // lands on the real total and stops there.
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(count()).toHaveTextContent('1');
    expect(count().className).not.toContain('pass__count--pop');

    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(count()).toHaveTextContent('1');
    expect(count().className).not.toContain('pass__count--pop');
  });
});

describe('Dashboard taking back an entry', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: TODAY });
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const logged = {
    id: 21,
    goal: { id: 1, title: 'Morning run' },
    logDate: TODAY_ISO,
    completed: true,
    note: 'Ran 3 miles',
    mood: 'good',
    placeName: 'Park',
    loggedAt: '2026-09-16T07:30:00Z',
  };

  it('removes an entry from Lately at once, and Undo puts it back as it was', async () => {
    loadWith([logged]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();
    expect(count()).toHaveTextContent('1');

    client.delete.mockResolvedValue({});
    loadWith([]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ran 3 miles' }));
    await act(async () => {});

    expect(client.delete).toHaveBeenCalledWith('/api/behaviors/21');
    expect(screen.queryByText('Ran 3 miles')).toBeNull();
    expect(screen.getByText('Removed Morning run')).toBeInTheDocument();
    // The week card follows on the same reload a log uses.
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(count()).toHaveTextContent('0');

    client.post.mockResolvedValue({ data: { ...logged, id: 22 } });
    loadWith([{ ...logged, id: 22 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', {
      goalId: 1,
      note: 'Ran 3 miles',
      completed: true,
      mood: 'good',
      logDate: TODAY_ISO,
      latitude: null,
      longitude: null,
      placeName: 'Park',
      durationSeconds: null,
      loggedAt: '2026-09-16T07:30:00Z',
      labelId: null,
    });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByText('Ran 3 miles')).toBeInTheDocument();
    expect(count()).toHaveTextContent('1');
  });

  it('keeps an entry, and says so, when removing it fails', async () => {
    loadWith([logged]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();

    client.delete.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ran 3 miles' }));
    await act(async () => {});

    expect(screen.getByText('Ran 3 miles')).toBeInTheDocument();
    expect(screen.getByText(/Couldn’t remove that entry/)).toBeInTheDocument();
  });

  it('offers Undo after saving from the log form, and Undo takes the entry back', async () => {
    loadWith([]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();

    fireEvent.click(screen.getByRole('button', { name: 'Log today' }));
    await act(async () => {});
    fireEvent.change(screen.getByLabelText('What did you do?'), { target: { value: 'Stretched' } });
    client.post.mockResolvedValue({ data: { id: 40, note: 'Stretched', goal: null, logDate: TODAY_ISO } });
    fireEvent.click(screen.getByRole('button', { name: 'Save entry' }));
    await act(async () => {});

    expect(screen.queryByRole('dialog', { name: 'Log today' })).not.toBeInTheDocument();
    expect(screen.getByText('Logged Stretched for today')).toBeInTheDocument();

    client.delete.mockResolvedValue({});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});
    expect(client.delete).toHaveBeenCalledWith('/api/behaviors/40');
  });

  it('logs an earlier day this week from its day chip, with an Undo that names the day', async () => {
    loadWith([]);
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();

    // Monday this week, from the week card's day strip, then the calendar.
    fireEvent.click(screen.getByRole('button', { name: /^Monday 14,/ }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Log this day' }));
    await act(async () => {});
    expect(screen.getByRole('dialog', { name: 'Log a day' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('What did you do?'), { target: { value: 'Stretched' } });
    client.post.mockResolvedValue({ data: { id: 41, note: 'Stretched', goal: null, logDate: '2026-09-14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save entry' }));
    await act(async () => {});

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', expect.objectContaining({ logDate: '2026-09-14' }));
    expect(screen.getByText('Logged Stretched for Monday')).toBeInTheDocument();

    client.delete.mockResolvedValue({});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});
    expect(client.delete).toHaveBeenCalledWith('/api/behaviors/41');
  });
});

describe('Dashboard logging from a goal ring', () => {
  const work = { id: 12, name: 'Work', color: 'blue' };
  const RUN = GOALS[0];
  const READ = { id: 2, title: 'Read', category: 'sleep', targetPerWeek: 7, frequency: 'daily' };
  const logged = {
    id: 21,
    goal: { id: 1, title: 'Morning run' },
    logDate: TODAY_ISO,
    completed: true,
    note: 'Morning run',
    loggedAt: '2026-09-16T07:30:00Z',
  };

  function serve({ goals = [RUN], behaviors = [], labels = [work] } = {}) {
    client.get.mockImplementation((url) => {
      if (url === '/api/goals') return Promise.resolve({ data: goals });
      if (url === '/api/labels') return Promise.resolve({ data: labels });
      if (url.startsWith('/api/todos')) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: behaviors });
    });
  }

  const show = async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();
  };

  const note = () => screen.getByRole('textbox', { name: 'Note' });

  /** What a ring logs with nothing put in its box. */
  const bare = {
    goalId: 1,
    note: 'Morning run',
    completed: true,
    mood: null,
    logDate: TODAY_ISO,
    latitude: null,
    longitude: null,
    placeName: null,
    labelId: null,
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: TODAY });
    localStorage.clear();
    // The first-run tour is a dialog of its own, with its own keys.
    localStorage.setItem('mordi-tour:', 'done');
    vi.clearAllMocks();
    resetLabelsCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a box under the ring on the first press, and saves nothing yet', async () => {
    serve();
    await show();
    expect(ring()).toHaveAttribute('aria-expanded', 'false');
    expect(ringBox()).toBeNull();

    ring().focus();
    await press(ring());

    expect(client.post).not.toHaveBeenCalled();
    expect(ringBox()).toBeInTheDocument();
    // Not a dialog over the page: nothing is dimmed, and nothing is locked.
    expect(ringBox()).not.toHaveAttribute('aria-modal');
    expect(document.querySelector('.app-overlay')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    // The ring is now the button that saves, and it still has focus.
    expect(ring()).toHaveAttribute('aria-expanded', 'true');
    expect(ring()).toHaveAttribute('aria-controls', ringBox().id);
    expect(ring()).not.toHaveAttribute('aria-disabled');
    expect(ring()).toHaveTextContent('Log it');
    expect(ring()).toHaveAccessibleName(/Press again to log it for today/);
    expect(ring()).toHaveFocus();
    // The box holds the fields and nothing to read first.
    expect(within(ringBox()).queryByText(/to log it for today/)).not.toBeInTheDocument();
  });

  it('logs the goal with nothing added on the second press, with an Undo', async () => {
    serve();
    await show();

    client.post.mockResolvedValue({ data: { ...logged, id: 30 } });
    serve({ behaviors: [{ ...logged, id: 30 }] });
    await logFromRing();

    expect(client.post).toHaveBeenCalledTimes(1);
    expect(client.post).toHaveBeenCalledWith('/api/behaviors', bare);
    expect(ringBox()).toBeNull();
    expect(ring()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Logged Morning run for today')).toBeInTheDocument();
    // The week follows on the reload.
    expect(ring()).toHaveAccessibleName(/1 of 3 logged this week\. Done today/);

    client.delete.mockResolvedValue({});
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});
    expect(client.delete).toHaveBeenCalledWith('/api/behaviors/30');
  });

  it('starts from the goal’s usual place', async () => {
    serve({ goals: [{ ...RUN, placeName: 'Riverside park' }] });
    await show();
    client.post.mockResolvedValue({ data: { ...logged, id: 30 } });

    await press(ring());
    expect(within(ringBox()).getByText('Riverside park')).toBeInTheDocument();
    await press(ring());

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', { ...bare, placeName: 'Riverside park' });
  });

  it('sends what was put in the box: a note, a mood, a place and a label', async () => {
    localStorage.setItem('mordi-last-place', JSON.stringify({ latitude: 52.37, longitude: 4.9, placeName: 'Vondelpark' }));
    serve();
    await show();
    client.post.mockResolvedValue({ data: { ...logged, id: 30 } });

    await press(ring());
    fireEvent.change(note(), { target: { value: '  Easy 5k by the river  ' } });
    fireEvent.click(within(ringBox()).getByRole('button', { name: 'Good' }));
    fireEvent.click(within(ringBox()).getByRole('button', { name: 'Last place' }));
    fireEvent.click(within(ringBox()).getByRole('button', { name: /^Label/ }));
    await act(async () => {});
    // The label picker is drawn outside the box; using it doesn't close it.
    fireEvent.pointerDown(screen.getByRole('menuitemradio', { name: 'Work' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Work' }));
    await act(async () => {});
    expect(ringBox()).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();

    await press(ring());

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', {
      goalId: 1,
      note: 'Easy 5k by the river',
      completed: true,
      mood: 'good',
      logDate: TODAY_ISO,
      latitude: 52.37,
      longitude: 4.9,
      placeName: 'Vondelpark',
      labelId: 12,
    });
    expect(ringBox()).toBeNull();
  });

  it('lets a picked mood be taken back, so no mood is sent', async () => {
    serve();
    await show();
    client.post.mockResolvedValue({ data: { ...logged, id: 30 } });

    await press(ring());
    const good = within(ringBox()).getByRole('button', { name: 'Good' });
    expect(good).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(good);
    expect(good).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(good);
    expect(good).toHaveAttribute('aria-pressed', 'false');
    await press(ring());

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', bare);
  });

  it('saves on Enter in the note, and hands focus back to the ring', async () => {
    serve();
    await show();
    client.post.mockResolvedValue({ data: { ...logged, id: 30 } });

    await press(ring());
    note().focus();
    fireEvent.change(note(), { target: { value: 'Intervals' } });
    fireEvent.keyDown(note(), { key: 'Enter' });
    await act(async () => {});

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', { ...bare, note: 'Intervals' });
    expect(ringBox()).toBeNull();
    expect(ring()).toHaveFocus();
  });

  it('keeps the ring from saving a goal already logged today until something is filled in', async () => {
    serve({ behaviors: [logged] });
    await show();
    expect(ring()).toHaveAccessibleName(/Done today/);

    await press(ring());
    expect(within(ringBox()).queryByText(/Already logged today/)).not.toBeInTheDocument();
    expect(ring()).toHaveAccessibleName(/Already logged today/);
    expect(ring()).toHaveAttribute('aria-disabled', 'true');

    // A stray extra press, and Enter in the empty note, add nothing.
    await press(ring());
    fireEvent.keyDown(note(), { key: 'Enter' });
    await act(async () => {});
    expect(client.post).not.toHaveBeenCalled();
    expect(ringBox()).toBeInTheDocument();

    // Spaces are not a note.
    fireEvent.change(note(), { target: { value: '   ' } });
    expect(ring()).toHaveAttribute('aria-disabled', 'true');

    fireEvent.change(note(), { target: { value: 'Second lap' } });
    expect(ring()).not.toHaveAttribute('aria-disabled');
    client.post.mockResolvedValue({ data: { ...logged, id: 31, note: 'Second lap' } });
    await press(ring());

    expect(client.post).toHaveBeenCalledTimes(1);
    expect(client.post).toHaveBeenCalledWith('/api/behaviors', { ...bare, note: 'Second lap' });
    expect(ringBox()).toBeNull();
  });

  it('does not count a usual place as something filled in, but does count a mood', async () => {
    serve({ goals: [{ ...RUN, placeName: 'Riverside park' }], behaviors: [logged] });
    await show();

    await press(ring());
    expect(ring()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(within(ringBox()).getByRole('button', { name: 'Great' }));
    expect(ring()).not.toHaveAttribute('aria-disabled');
    fireEvent.click(within(ringBox()).getByRole('button', { name: 'Great' }));
    expect(ring()).toHaveAttribute('aria-disabled', 'true');
  });

  it('catches a quick return to the ring before the reload lands', async () => {
    serve();
    await show();

    // The reload after the first log never comes back, so the week still
    // shows nothing logged when the ring is pressed again.
    client.post.mockResolvedValue({ data: { id: 30 } });
    client.get.mockImplementation(() => new Promise(() => {}));
    await logFromRing();
    expect(client.post).toHaveBeenCalledTimes(1);

    await press(ring());
    expect(ring()).toHaveAccessibleName(/Already logged today/);
    expect(ring()).toHaveAttribute('aria-disabled', 'true');
    await press(ring());

    expect(client.post).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape without saving, and hands focus back to the ring', async () => {
    serve();
    await show();

    await press(ring());
    note().focus();
    fireEvent.change(note(), { target: { value: 'Not this one' } });
    fireEvent.keyDown(note(), { key: 'Escape' });
    await act(async () => {});

    expect(ringBox()).toBeNull();
    expect(ring()).toHaveFocus();
    expect(ring()).toHaveAttribute('aria-expanded', 'false');
    expect(client.post).not.toHaveBeenCalled();

    // Opened again, it starts empty.
    await press(ring());
    expect(note()).toHaveValue('');
  });

  it('closes on a press anywhere outside the ring and the box, without saving', async () => {
    serve();
    await show();

    await press(ring());
    // Inside the box, and on the ring itself, it stays.
    fireEvent.pointerDown(note());
    fireEvent.pointerDown(ring());
    fireEvent.pointerUp(ring());
    expect(ringBox()).toBeInTheDocument();

    fireEvent.pointerDown(document.querySelector('.pass'));
    await act(async () => {});

    expect(ringBox()).toBeNull();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('closes on Cancel without saving', async () => {
    serve();
    await show();

    await press(ring());
    fireEvent.click(within(ringBox()).getByRole('button', { name: 'Cancel' }));
    await act(async () => {});

    expect(ringBox()).toBeNull();
    expect(ring()).toHaveFocus();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('closes when a dialog opens', async () => {
    serve();
    await show();

    await press(ring());
    fireEvent.click(screen.getByRole('button', { name: 'Log today' }));
    await act(async () => {});

    expect(ringBox()).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Log today' })).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('closes when focus goes into a dialog opened from anywhere else', async () => {
    serve();
    await show();
    await press(ring());

    // A dialog some other part of the page opened, as Modal draws one.
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.innerHTML = '<button type="button">Close</button>';
    document.body.append(dialog);
    await act(async () => dialog.querySelector('button').focus());

    expect(ringBox()).toBeNull();
    expect(client.post).not.toHaveBeenCalled();
    dialog.remove();
  });

  it('keeps the box open, with what was typed, when the save fails', async () => {
    serve();
    await show();
    client.post.mockRejectedValue(new Error('offline'));

    await press(ring());
    fireEvent.change(note(), { target: { value: 'Hill repeats' } });
    await press(ring());

    expect(client.post).toHaveBeenCalledTimes(1);
    expect(ringBox()).toBeInTheDocument();
    expect(within(ringBox()).getByRole('alert')).toHaveTextContent('Couldn’t log that. Check your connection and try again.');
    expect(note()).toHaveValue('Hill repeats');
    expect(ring()).toHaveAttribute('aria-expanded', 'true');

    // And the ring saves it on the next press.
    client.post.mockResolvedValue({ data: { ...logged, id: 30, note: 'Hill repeats' } });
    await press(ring());
    expect(client.post).toHaveBeenLastCalledWith('/api/behaviors', { ...bare, note: 'Hill repeats' });
    expect(ringBox()).toBeNull();
  });

  it('has one box at a time: another ring takes it over', async () => {
    serve({ goals: [RUN, READ] });
    await show();

    await press(ring());
    fireEvent.change(note(), { target: { value: 'For the run' } });
    // A real press on the other ring is a pointer down, then the click.
    fireEvent.pointerDown(ring('Read'));
    fireEvent.pointerUp(ring('Read'));
    await press(ring('Read'));

    expect(ringBox()).toBeNull();
    expect(ringBox('Read')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(note()).toHaveValue('');
    expect(ring()).toHaveAttribute('aria-expanded', 'false');
    expect(ring('Read')).toHaveAttribute('aria-expanded', 'true');
    expect(client.post).not.toHaveBeenCalled();
  });

  it('closes when its ring is dragged, and the drag is not a press', async () => {
    serve({ goals: [RUN, READ] });
    await show();

    // jsdom has no layout, so nothing is ever under the pointer.
    document.elementFromPoint = () => null;
    await press(ring());
    fireEvent.pointerDown(ring(), { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    // Under the threshold it is still a press.
    fireEvent.pointerMove(window, { clientX: 14, clientY: 10, pointerId: 1 });
    expect(ringBox()).toBeInTheDocument();
    fireEvent.pointerMove(window, { clientX: 60, clientY: 10, pointerId: 1 });
    expect(ringBox()).toBeNull();

    // Let go over the same ring: the click that follows opens nothing.
    fireEvent.pointerUp(window, { pointerId: 1 });
    await press(ring());
    expect(ringBox()).toBeNull();
    expect(client.post).not.toHaveBeenCalled();

    // The next press is a press again.
    fireEvent.pointerDown(ring(), { button: 0, clientX: 10, clientY: 10, pointerId: 2 });
    fireEvent.pointerUp(window, { pointerId: 2 });
    await press(ring());
    expect(ringBox()).toBeInTheDocument();
    delete document.elementFromPoint;
  });

  it('still moves a ring with the arrow keys while its box is open', async () => {
    serve({ goals: [RUN, READ] });
    await show();

    await press(ring());
    expect(ring().style.order).toBe('0');
    fireEvent.keyDown(ring(), { key: 'ArrowRight' });
    expect(ring().style.order).toBe('1');
    expect(ringBox()).toBeInTheDocument();
  });

  it('takes Tab from the ring into the box, and Shift+Tab back out to the ring', async () => {
    serve({ goals: [RUN, READ] });
    await show();

    ring().focus();
    await press(ring());
    fireEvent.keyDown(ring(), { key: 'Tab' });
    expect(note()).toHaveFocus();

    const cancel = within(ringBox()).getByRole('button', { name: 'Cancel' });
    cancel.focus();
    fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
    expect(ring()).toHaveFocus();
  });
});

describe('Dashboard Entry and labels', () => {
  const work = { id: 12, name: 'Work', color: 'blue' };
  const health = { id: 3, name: 'Health', color: 'green' };
  const logged = {
    id: 21,
    goal: null,
    logDate: TODAY_ISO,
    completed: true,
    note: 'Sent the invoice',
    loggedAt: '2026-09-16T07:30:00Z',
    label: null,
  };

  /** Goals, labels, to-dos and entries, each from its own path. */
  function serve({ behaviors = [], labels = [work, health], todos = [] } = {}) {
    client.get.mockImplementation((url) => {
      if (url === '/api/goals') return Promise.resolve({ data: GOALS });
      if (url === '/api/labels') return Promise.resolve({ data: labels });
      if (url.startsWith('/api/todos')) return Promise.resolve({ data: todos });
      return Promise.resolve({ data: behaviors });
    });
  }

  const show = async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );
    await settle();
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: TODAY });
    localStorage.clear();
    vi.clearAllMocks();
    resetLabelsCache();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows Entry on a new account’s page, with nothing else switched on', async () => {
    serve();
    await show();
    expect(screen.getByRole('heading', { level: 2, name: 'Entry' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'To do' })).not.toBeInTheDocument();
    // No Timer on the page, so nothing to start one with.
    expect(screen.queryByRole('button', { name: 'Time this' })).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('mordi-modules'))).toEqual({ mode: 'focused', on: ['entry'] });
    expect(localStorage.getItem('mordi-entry-introduced')).toBe('1');
  });

  it('puts Entry in a card of its own above To do and the Timer', async () => {
    localStorage.setItem('mordi-modules', JSON.stringify({ mode: 'everything', on: [] }));
    serve();
    await show();

    const titles = [...document.querySelectorAll('.dash__col:last-child .app-panel__title')].map((h) => h.textContent);
    expect(titles.slice(0, 3)).toEqual(['Entry', 'To do', 'Timer']);
    const entryCard = screen.getByRole('region', { name: 'Entry' });
    expect(entryCard).toHaveClass('app-panel');
    expect(entryCard.contains(screen.getByRole('heading', { level: 2, name: 'To do' }))).toBe(false);
    // With the Timer on the page and nothing on its clock.
    expect(screen.getByRole('button', { name: 'Time this' })).toBeDisabled();
  });

  it('leaves Entry off the page once it is switched off', async () => {
    localStorage.setItem('mordi-entry-introduced', '1');
    localStorage.setItem('mordi-modules', JSON.stringify({ mode: 'focused', on: ['todo'] }));
    serve();
    await show();
    expect(screen.queryByRole('heading', { level: 2, name: 'Entry' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'To do' })).toBeInTheDocument();
  });

  it('saves a line from the Entry field into Lately, with the Undo a saved timer gets', async () => {
    serve();
    await show();
    expect(screen.queryByText('Sent the invoice')).not.toBeInTheDocument();

    client.post.mockResolvedValue({ data: logged });
    serve({ behaviors: [logged] });
    const field = screen.getByRole('textbox', { name: 'What did you just do?' });
    fireEvent.change(field, { target: { value: 'Sent the invoice' } });
    fireEvent.submit(field.closest('form'));
    await act(async () => {});

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', {
      goalId: null,
      note: 'Sent the invoice',
      mood: null,
      completed: true,
      logDate: TODAY_ISO,
      labelId: null,
    });
    expect(field).toHaveValue('');
    // Lately has it, on the reload a saved timer uses.
    const lately = screen.getByRole('region', { name: 'Lately' });
    expect(within(lately).getByText('Sent the invoice')).toBeInTheDocument();
    expect(screen.getByText('Saved Sent the invoice')).toBeInTheDocument();

    client.delete.mockResolvedValue({});
    serve({ behaviors: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});
    expect(client.delete).toHaveBeenCalledWith('/api/behaviors/21');
    expect(within(lately).queryByText('Sent the invoice')).not.toBeInTheDocument();
  });

  it('starts the Timer card from the Entry field’s stopwatch', async () => {
    localStorage.setItem('mordi-modules', JSON.stringify({ mode: 'everything', on: [] }));
    serve();
    await show();

    fireEvent.change(screen.getByRole('textbox', { name: 'What did you just do?' }), { target: { value: 'Deep work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Time this' }));
    await act(async () => {});

    const timer = screen.getByRole('region', { name: 'Timer' });
    expect(within(timer).getByText('Running')).toBeInTheDocument();
    expect(within(timer).getByText('Deep work')).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Time this' })).not.toBeInTheDocument();
  });

  it('shows an entry’s label in Lately, as the label reads now', async () => {
    // Renamed since the entry was loaded with its copy.
    serve({ behaviors: [{ ...logged, label: { id: 12, name: 'Job', color: 'red' } }] });
    await show();
    const lately = screen.getByRole('region', { name: 'Lately' });
    expect(within(lately).getByRole('button', { name: 'Label for Sent the invoice: Work' })).toHaveTextContent('Work');
  });

  it('labels an entry from Lately at once, and keeps the pill once it is saved', async () => {
    serve({ behaviors: [logged] });
    await show();
    const lately = screen.getByRole('region', { name: 'Lately' });

    let answer;
    client.put.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    fireEvent.click(within(lately).getByRole('button', { name: 'Label for Sent the invoice: None' }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Work' }));
    await act(async () => {});

    expect(client.put).toHaveBeenCalledWith('/api/behaviors/21/label', { labelId: 12 });
    // Before the server answers.
    expect(within(lately).getByRole('button', { name: 'Label for Sent the invoice: Work' })).toBeInTheDocument();

    serve({ behaviors: [{ ...logged, label: work }] });
    await act(async () => answer({ data: { ...logged, label: work } }));
    await act(async () => {});
    expect(within(lately).getByRole('button', { name: 'Label for Sent the invoice: Work' })).toBeInTheDocument();
  });

  it('takes a label off an entry with None', async () => {
    serve({ behaviors: [{ ...logged, label: work }] });
    await show();
    client.put.mockResolvedValue({ data: { ...logged, label: null } });

    fireEvent.click(screen.getByRole('button', { name: 'Label for Sent the invoice: Work' }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('menuitem', { name: 'None' }));
    await act(async () => {});

    expect(client.put).toHaveBeenCalledWith('/api/behaviors/21/label', { labelId: null });
    expect(screen.getByRole('button', { name: 'Label for Sent the invoice: None' })).toBeInTheDocument();
  });

  it('undoes the label, and says so, when it cannot be saved', async () => {
    serve({ behaviors: [logged] });
    await show();
    client.put.mockRejectedValue(new Error('offline'));

    fireEvent.click(screen.getByRole('button', { name: 'Label for Sent the invoice: None' }));
    await act(async () => {});
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Health' }));
    await act(async () => {});

    expect(screen.getByRole('button', { name: 'Label for Sent the invoice: None' })).toBeInTheDocument();
    expect(screen.getByText('Couldn’t change that label. Check your connection and try again.')).toBeInTheDocument();
  });

  it('puts a removed entry back with the label it carried', async () => {
    serve({ behaviors: [{ ...logged, label: work }] });
    await show();

    client.delete.mockResolvedValue({});
    serve({ behaviors: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Remove Sent the invoice' }));
    await act(async () => {});
    client.post.mockResolvedValue({ data: { ...logged, id: 22, label: work } });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {});

    expect(client.post).toHaveBeenCalledWith('/api/behaviors', expect.objectContaining({ note: 'Sent the invoice', labelId: 12 }));
  });

  it('shows a finished to-do’s label in Lately, to read only', async () => {
    serve({
      todos: [
        {
          id: 7,
          text: 'Renew library card',
          done: true,
          completedOn: TODAY_ISO,
          completedAt: '2026-09-16T08:00:00Z',
          label: health,
        },
      ],
    });
    await show();
    const lately = screen.getByRole('region', { name: 'Lately' });
    const row = within(lately).getByText('Renew library card').closest('li');
    expect(within(row).getByText('Health')).toHaveClass('label-pill');
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
  });
});
