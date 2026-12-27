export function Waveform({ weeks, className }: { weeks: number[]; className: string }) {
  const peak = Math.max(0, ...weeks);
  return (
    <span className={className} aria-hidden="true" data-still={peak === 0}>
      {peak > 0 &&
        weeks.map((value, i) => {
          const height = Math.sqrt(value / peak);
          return (
            <i
              key={i}
              style={{
                height: (height * 100).toFixed(1) + "%",
                opacity: value ? 0.52 + height * 0.4 : 0,
              }}
            />
          );
        })}
    </span>
  );
}
