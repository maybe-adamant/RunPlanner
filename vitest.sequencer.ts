import { stat } from 'node:fs/promises';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Starts the longest files first, so no long file runs alone at the end of a lane: files
 * without a recorded run first, larger first, then the rest by their last duration.
 * Vitest's own order compares a mix of the two keys and can start a long file last.
 */
export class LongestFirstSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const keyed = await Promise.all(
      files.map(async (file) => {
        const duration = this.ctx.cache.getTestSpecificationResult(file)?.duration;
        const size =
          duration === undefined
            ? await stat(file.moduleId).then(
                (stats) => stats.size,
                () => 0,
              )
            : 0;
        return { file, recorded: duration !== undefined, weight: duration ?? size };
      }),
    );
    return keyed
      .sort((a, b) => (a.recorded === b.recorded ? b.weight - a.weight : a.recorded ? 1 : -1))
      .map(({ file }) => file);
  }
}
