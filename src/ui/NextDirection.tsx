/** The compass direction of the next gem, on its own HUD line: the full word wraps, it is never cut (quest requirement 6l). */
export function NextDirection({ bearing, label }: { bearing: number; label: string }) {
  return (
    <div className="hud-dir" data-testid="next-dir">
      <span className="arrow" style={{ transform: `rotate(${Math.round(bearing / 45) * 45}deg)` }} aria-hidden="true">
        ↑
      </span>{' '}
      {label}
    </div>
  )
}
