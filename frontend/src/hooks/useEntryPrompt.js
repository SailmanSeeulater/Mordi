import { useEffect, useState } from 'react';
import { entryPrompt, msToNextPrompt } from '../lib/entryPrompts';

/**
 * The Entry field's placeholder for right now, kept current.
 *
 * It is worked out from the clock, so it only needs looking at again when
 * the half hour turns over: one timer set for that moment, not a tick. A tab
 * in the background has its timers held back, and a laptop asleep has none,
 * so it is also read afresh whenever the tab comes back into view.
 */
export default function useEntryPrompt() {
  const [prompt, setPrompt] = useState(() => entryPrompt(new Date()));

  useEffect(() => {
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      setPrompt(entryPrompt(now));
      // Set again each time: the next boundary is always measured from now.
      timer = setTimeout(refresh, msToNextPrompt(now));
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    timer = setTimeout(refresh, msToNextPrompt(new Date()));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return prompt;
}
