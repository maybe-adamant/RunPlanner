import { beforeAll, describe, expect, it, vi } from 'vitest';

import { catalog } from '@run-planner/hades2-catalog';
import { semanticAddressKey } from '@run-planner/engine/authored-project';
import type { SemanticFinding } from '@run-planner/engine/simulation';
import { projectFromRunRecord, RunImportWalk, type RunImportAnswer } from '../src/import';
import type { RunImportContext } from '../src/import';
import type { RunImportReportEntry } from '../src/report';
import { searchRoomMoves, type RoomMoves } from '../src/room-moves';
import { fixture, throughRoom } from './support/run-import';

/** Codes the walk takes for findings other than questions here; empty, the areas' own rule. */
const notQuestions = new Set<string>();
vi.mock('../src/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/areas')>();
  return {
    ...actual,
    isQuestionFinding: (finding: SemanticFinding) =>
      !notQuestions.has(finding.code) && actual.isQuestionFinding(finding),
  };
});

/** The walk's answering internals a scenario drives. */
interface Walk {
  readonly turn: number;
  readonly context: RunImportContext;
  readonly assembly: RunImportWalk['assembly'];
  readonly entries: RunImportReportEntry[];
  answer: (reason: SemanticFinding) => boolean;
  answerInOrder: (
    reason: SemanticFinding,
    answered: Set<string>,
    owns?: (other: SemanticFinding) => boolean,
  ) => RunImportAnswer;
  probe: <Result>(run: () => Result) => Result;
}

type Answerer = (reason: SemanticFinding) => boolean;
const proto = RunImportWalk.prototype as unknown as { answer: Answerer };
const recordAnswer: Answerer = proto.answer;

/**
 * Imports the record, answering each question with `answer` given the walk and
 * the record's own answerer.
 */
function importAnswering(answer: (walk: Walk, reason: SemanticFinding) => boolean) {
  proto.answer = function (this: RunImportWalk, reason) {
    return answer(this as unknown as Walk, reason);
  };
  try {
    return projectFromRunRecord(catalog, throughRoom(fixture('underworld-1049'), 4));
  } finally {
    proto.answer = recordAnswer;
  }
}

/** Answers with the record's own answerer, on the walk's state. */
const byRecord = (walk: Walk, reason: SemanticFinding) => recordAnswer.call(walk, reason);

/** Runs `scenario` on a probe of the walk, its questions answered by `answer`. */
function scripted<Result>(walk: Walk, answer: Answerer, scenario: () => Result): Result {
  return walk.probe(() => {
    walk.answer = answer;
    try {
      return scenario();
    } finally {
      delete (walk as Partial<Walk>).answer;
    }
  });
}

const code = (reason: SemanticFinding) => reason.code;

/** Each leaf of a room search as its steps' labels. */
const leafSteps = (search: RoomMoves) =>
  search.leaves.map((leaf) =>
    leaf.steps.map((step) => (step.op === 'apply' ? step.label : step.op)),
  );

/** A room search whose context answers `target` with `script`, else as the walk does. */
function searchScripted(
  walk: Walk,
  target: string,
  script: (asked: number, walkAnswer: () => RunImportAnswer) => RunImportAnswer,
) {
  return walk.probe(() => {
    let asked = 0;
    const answer = (reason: SemanticFinding) =>
      reason.code === target
        ? script((asked += 1), () => walk.context.answer(reason))
        : walk.context.answer(reason);
    return { steps: leafSteps(searchRoomMoves({ ...walk.context, answer }, walk.turn)), asked };
  });
}

/*
 * The Underworld capture through F_Story01. In Chaos's room (turn 3) the walk
 * asks its door's reward as two questions of F_Combat06 (F-r4): the pickup to
 * place and the reward itself. The opening room (turn 0) is settled once the
 * search passes it, its door's store among its questions.
 */
describe('a question whose answer waits on the walk', () => {
  const placement = 'roomActionPlacementRequired';
  const reward = 'rewardMissing';
  const store = 'batchRewardStoreMissing';
  let doorQuestions: readonly string[] = [];
  const settled: Record<string, readonly string[]> = {};
  let nonQuestion: readonly string[] = [];
  let unowned: { readonly result: RunImportAnswer; readonly asked: readonly string[] };
  let ghost: {
    readonly applied: boolean;
    readonly result: RunImportAnswer;
    readonly unchanged: boolean;
  };
  const visit: Record<string, ReturnType<typeof searchScripted>> = {};
  const settle: Record<string, ReturnType<typeof searchScripted>> = {};

  beforeAll(() => {
    const searched = new Set<number>();
    let doorState = false;
    importAnswering((walk, reason) => {
      const reasons = walk.assembly.evaluation.issue?.reasons ?? [];
      if (!searched.has(walk.turn) && (walk.turn === 0 || walk.turn === 3)) {
        searched.add(walk.turn);
        const scripts = walk.turn === 0 ? settle : visit;
        scripts.record = searchScripted(walk, store, (_, walkAnswer) => walkAnswer());
        scripts.waits = searchScripted(walk, store, () => 'waits');
        scripts.refused = searchScripted(walk, store, () => false);
        scripts.another = searchScripted(walk, store, (asked, walkAnswer) =>
          asked === 1 ? 'another' : walkAnswer(),
        );
      }
      if (!doorState && walk.turn === 3 && reasons.length === 2) {
        doorState = true;
        doorQuestions = reasons.map(code);
        const [waiting, other] = reasons as [SemanticFinding, SemanticFinding];
        const owns = (id: string) => id === 'F-r4';
        // The pickup waits on the walk; its room's reward is answered.
        for (const [name, answers] of [
          ['another', (asked: SemanticFinding) => asked.code !== placement],
          ['both wait', () => false],
        ] as const) {
          const asked: string[] = [];
          scripted(
            walk,
            (question) => {
              asked.push(question.code);
              if (answers(question)) return true;
              walk.context.wait();
              return false;
            },
            () => walk.context.settleQuestions(owns),
          );
          settled[name] = asked;
        }
        // A reason the waiting question's ownership or the question rule excludes stays unanswered.
        const waitAll = (asked: string[]) => (question: SemanticFinding) => {
          asked.push(question.code);
          walk.context.wait();
          return false;
        };
        const askedUnowned: string[] = [];
        unowned = {
          result: scripted(walk, waitAll(askedUnowned), () =>
            walk.answerInOrder(waiting, new Set(), (candidate) => candidate !== other),
          ),
          asked: askedUnowned,
        };
        const askedNonQuestion: string[] = [];
        notQuestions.add(reward);
        try {
          scripted(walk, waitAll(askedNonQuestion), () => walk.context.settleQuestions(owns));
        } finally {
          notQuestions.delete(reward);
        }
        nonQuestion = askedNonQuestion;
        // The other answerer authors its answer and then fails: nothing of it is kept.
        let applied = false;
        ghost = scripted(
          walk,
          (question) => {
            if (question !== other) {
              walk.context.wait();
              return false;
            }
            applied = recordAnswer.call(walk, question);
            walk.context.used.add('ghost');
            walk.context.maxHealthRolls.set('ghost', 1 as never);
            walk.context.note({ area: 'reward', reason: 'notInRecord', address: other.origin });
            return false;
          },
          () => {
            const before = walk.assembly;
            const entries = walk.entries.length;
            const result = walk.answerInOrder(waiting, new Set());
            return {
              applied,
              result,
              unchanged:
                walk.assembly === before &&
                walk.entries.length === entries &&
                !walk.context.used.has('ghost') &&
                !walk.context.maxHealthRolls.has('ghost'),
            };
          },
        );
      }
      return byRecord(walk, reason);
    });
  });

  it("answers its room's other question first and is asked again", () => {
    expect(doorQuestions).toEqual([placement, reward]);
    expect(settled.another).toEqual([placement, reward, placement]);
  });

  it('ends when every question of its room waits', () => {
    expect(settled['both wait']).toEqual([placement, reward]);
  });

  it('never answers a reason the walk does not own or that is not a question', () => {
    expect(unowned).toEqual({ result: 'waits', asked: [placement] });
    expect(nonQuestion).toEqual([placement]);
  });

  it("keeps nothing of another question's failed answer", () => {
    expect(ghost).toEqual({ applied: true, result: 'waits', unchanged: true });
  });

  it("is asked again in a room search's settlement once another is answered", () => {
    // The opening room's settlement reaches its door store's question after its sweep; the
    // other question's answer is one more step there.
    const recorded = settle.record!.steps[0]!;
    const at = recorded.indexOf('sweep') + 1;
    expect(settle.record!.asked).toBe(1);
    expect(settle.another).toEqual({
      steps: [[...recorded.slice(0, at), 'answer', ...recorded.slice(at)]],
      asked: 2,
    });
  });

  it('keeps the guesses of a settlement, as a refusal does', () => {
    const guessed = (steps: readonly (readonly string[])[]) =>
      steps.some((leaf) => leaf.some((label) => label.startsWith(`${store} `)));
    expect(guessed(settle.record!.steps)).toBe(false);
    expect(guessed(settle.waits!.steps)).toBe(true);
    expect(settle.waits!.steps).toEqual(settle.refused!.steps);
  });

  it("leaves a room's own questions for a later move, where a refusal guesses", () => {
    const guessed = (steps: readonly (readonly string[])[]) =>
      steps.some((leaf) => leaf.some((label) => label.startsWith(`${store} `)));
    expect(visit.record!.asked).toBe(1);
    expect(guessed(visit.refused!.steps)).toBe(true);
    expect(visit.waits).toEqual({ steps: [], asked: 1 });
  });
});

describe('two questions of a room that both wait', () => {
  it('fall back as a refusal does, at the same stop', () => {
    const door = '["incomingReward","Underworld","F","F-r4"]';
    const stopping = (decline: (walk: Walk) => void) =>
      importAnswering((walk, reason) => {
        const reasons = walk.assembly.evaluation.issue?.reasons ?? [];
        if (
          semanticAddressKey(reason.origin) === door &&
          reasons.filter((other) => semanticAddressKey(other.origin) === door).length === 2
        ) {
          decline(walk);
          return false;
        }
        return byRecord(walk, reason);
      });
    const waited = stopping((walk) => walk.context.wait());
    const refused = stopping((walk) => walk.context.refuse());
    expect(waited.kind).toBe('stopped');
    expect(waited.kind === 'stopped' && waited.stop).toMatchObject({
      code: 'roomActionPlacementRequired',
      record: { roomIndex: 4 },
    });
    expect(waited.kind === 'stopped' && waited.stop).toEqual(
      refused.kind === 'stopped' && refused.stop,
    );
    expect(waited.report.entries).toEqual(refused.report.entries);
  });
});
