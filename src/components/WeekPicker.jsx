import Icon from './Icon';
import { addDays, weekOf } from '../lib/week';

// Pilih periode mingguan (Senin-Minggu) dengan panah sebelumnya/berikutnya.
export default function WeekPicker({ start, onChange }) {
  const week = weekOf(start);
  const current = weekOf();
  const isCurrent = week.start === current.start;

  return (
    <div className="week-picker">
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(addDays(week.start, -7))}
        aria-label="Minggu sebelumnya"
      >
        <Icon name="chevronLeft" size={18} />
      </button>
      <span className="week-label">
        {week.label}
        {isCurrent && <small>minggu ini</small>}
      </span>
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(addDays(week.start, 7))}
        disabled={week.start >= current.start}
        aria-label="Minggu berikutnya"
      >
        <Icon name="chevronRight" size={18} />
      </button>
      {!isCurrent && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(current.start)}>
          Minggu ini
        </button>
      )}
    </div>
  );
}
