import { labelHex } from '../lib/labels';
import './labels.css';

/**
 * A label as it shows on an item: its name on a tint of its colour, the same
 * shape and size as a to-do's priority tag. The tint and the text are mixed
 * in labels.css from `--label`, set here from the colour's value.
 *
 * The name is the meaning; the colour only helps find it. A screen reader
 * hears "Label: Work", since "Work" beside a line of text says little alone;
 * `bare` leaves that out where what surrounds the pill already says it.
 */
export default function LabelPill({ label, className = '', bare = false }) {
  return (
    <span className={`label-pill${className ? ` ${className}` : ''}`} style={{ '--label': labelHex(label.color) }}>
      {!bare && <span className="app-sr">Label: </span>}
      {label.name}
    </span>
  );
}

/** The colour on its own, beside a label's name in a list. Decoration: the name is next to it. */
export function LabelDot({ color }) {
  return <span className="label-dot" style={{ '--label': labelHex(color) }} aria-hidden="true" />;
}
