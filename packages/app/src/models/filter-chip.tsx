interface FilterChipProps {
  icon: string;
  label: string;
  /** How many models it would keep, shown until it is on. Left out for one that needs no number. */
  count?: number;
  isOn: boolean;
  onClick: () => void;
}

/** A filter of a list of models, which a press turns on and another turns off. */
export function FilterChip({ icon, label, count, isOn, onClick }: FilterChipProps) {
  return (
    <button type="button" className="filter-chip" aria-pressed={isOn} onClick={onClick}>
      <i className={icon} aria-hidden="true" />
      {label}
      {isOn ? <i className="ic-phosphor-x" aria-hidden="true" /> : null}
      {!isOn && count !== undefined ? <span className="filter-count">{count}</span> : null}
    </button>
  );
}
