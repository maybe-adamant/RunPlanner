import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import type { WorkspacePreviousRunsControl } from '@planner/projections/structured-workspace';

/** The Route panel's previous-run flags, collapsed until opened. */
export function RoutePreviousRuns({
  control,
  routeKey,
}: {
  readonly control: WorkspacePreviousRunsControl;
  readonly routeKey: string;
}) {
  const dispatch = useAppDispatch();
  const prefix = `${routeKey}-previous-runs`;
  // Every family any biome forces is a column; a biome without it leaves its cell empty.
  const families = (['Shovel', 'Pickaxe'] as const).filter((family) =>
    control.toolPoints.some((entry) => entry.families.some((cell) => cell.family === family)),
  );
  return (
    <details className="route-previous-runs">
      <summary className="route-section-heading">
        Previous runs
        {control.onCount === 0 ? null : (
          <span className="route-previous-runs-count"> · {control.onCount} on</span>
        )}
      </summary>
      <div className="route-run-modifier-controls">
        {control.storyRooms.map((room) => (
          <label className="route-run-modifier-toggle" key={room.gameName}>
            <span>
              {room.label} not met in the last {room.runs} runs
            </span>
            <input
              type="checkbox"
              checked={room.on}
              onChange={() => dispatch(authoredProjectCommandDispatched(room.toggle.command))}
            />
          </label>
        ))}
        {control.toolPoints.length === 0 ? null : (
          <table className="route-previous-runs-tools" aria-labelledby={`${prefix}-tools`}>
            <caption id={`${prefix}-tools`}>
              Last run reached the boss without its seed or ore
            </caption>
            <thead>
              <tr>
                <th scope="col" />
                {families.map((family) => (
                  <th scope="col" key={family}>
                    {family}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {control.toolPoints.map((entry) => (
                <tr key={entry.biomeKey}>
                  <th scope="row">{entry.label}</th>
                  {families.map((family) => {
                    const cell = entry.families.find((candidate) => candidate.family === family);
                    return (
                      <td key={family}>
                        {cell === undefined ? null : (
                          <input
                            type="checkbox"
                            aria-label={`${entry.label} ${family}`}
                            checked={cell.on}
                            onChange={() =>
                              dispatch(authoredProjectCommandDispatched(cell.toggle.command))
                            }
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </details>
  );
}
