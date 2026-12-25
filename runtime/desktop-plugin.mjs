// Tell the desktop window what quitting now would interrupt. It asks with a
// line on standard input and reads the answer from standard output.
import { createInterface } from 'node:readline';

export const name = 'linux-desktop';
export const inject = ['agents', 'jobs'];

export function apply(ctx) {
  const questions = createInterface({ input: process.stdin });
  questions.on('line', async question => {
    if (question !== 'unfinished?') return;
    try {
      console.log(`desktop unfinished: ${await unfinished(ctx)}`);
    } catch {
      // The window asks before quitting when it gets no answer.
    }
  });
  process.stdin.on('error', () => {});
  process.stdin.unref?.();
  ctx.effect(() => () => questions.close());
}

/** The same rule as the official desktop app. */
async function unfinished(ctx) {
  const agents = ctx.agents.list();
  const tasks = agents.some(agent => agent.status === 'running' || agent.inbox.nextTurn.length > 0 || agent.inbox.nextStep.length > 0)
    || [undefined, ...agents].some(agent => ctx.jobs.list(agent?.id).some(job => job.status === 'running' || job.status === 'stopping'));
  let reminders = false;
  for (const agent of agents) {
    const activity = await ctx.waterfall('workspace/session-activity', { sessionId: agent.id }, () => Promise.resolve([]));
    reminders ||= activity.some(entry => entry.kind === 'schedule');
  }
  return [tasks && 'tasks', reminders && 'reminders'].filter(Boolean).join(' ') || 'nothing';
}
