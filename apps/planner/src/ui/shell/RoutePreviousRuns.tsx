import { authoredProjectCommandDispatched } from '@planner/state/projectWorkspaceSlice';
import { useAppDispatch } from '@planner/state/store';
import type { WorkspacePreviousRunsControl } from '@planner/projections/structured-workspace';
import { ArtworkIcon } from '@planner/ui/artwork/ArtworkIcon';
import { npcPortrait } from '@planner/ui/artwork/npcs/npcArtwork';
import { biomeIcon, gatheringToolIcon } from '@planner/ui/artwork/roomArtwork';

/** The Route panel's previous-run flags: Story rooms skipped, then the tool grid. */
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
  const cells = control.toolPoints.flatMap((entry) => entry.families);
  const columns = (['Shovel', 'Pickaxe'] as const).flatMap((family) => {
    const cell = cells.find((candidate) => candidate.family === family);
    return cell === undefined ? [] : [{ family, missed: cell.missed }];
  });
  return (
    <section className="route-run-modifiers" aria-labelledby={`${prefix}-heading`}>
      <h3 id={`${prefix}-heading`} className="route-section-heading">
        Previous runs
      </h3>
      <div className="route-run-modifier-controls">
        {control.storyRooms.map((room) => (
          <label className="route-run-modifier-switch" key={room.gameName}>
            <input
              type="checkbox"
              checked={room.on}
              onChange={() => dispatch(authoredProjectCommandDispatched(room.toggle.command))}
            />
            <ArtworkIcon className="artwork-label-icon" source={npcPortrait(room.npcKey)} />
            <span>
              {room.label} skipped in the last {room.runs} runs
            </span>
          </label>
        ))}
        {control.toolPoints.length === 0 ? null : (
          <table className="route-previous-runs-tools" aria-labelledby={`${prefix}-tools`}>
            <caption id={`${prefix}-tools`}>Last run reached the boss and missed its</caption>
            <thead>
              <tr>
                {columns.map(({ family, missed }) => (
                  <th scope="col" key={family}>
                    <span className="route-previous-runs-label">
                      <ArtworkIcon
                        className="artwork-label-icon"
                        source={gatheringToolIcon(family)}
                      />
                      {missed}
                    </span>
                  </th>
                ))}
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {control.toolPoints.map((entry) => (
                <tr key={entry.biomeKey}>
                  {columns.map(({ family }) => {
                    const cell = entry.families.find((candidate) => candidate.family === family);
                    return (
                      <td key={family}>
                        {cell === undefined ? null : (
                          <input
                            type="checkbox"
                            aria-label={`${entry.label} ${cell.missed}`}
                            checked={cell.on}
                            onChange={() =>
                              dispatch(authoredProjectCommandDispatched(cell.toggle.command))
                            }
                          />
                        )}
                      </td>
                    );
                  })}
                  <th scope="row">
                    <span className="route-previous-runs-label">
                      <ArtworkIcon
                        className="artwork-label-icon"
                        source={biomeIcon(entry.biomeKey)}
                      />
                      {entry.label}
                    </span>
                  </th>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
