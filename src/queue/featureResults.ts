import {safeError, type Entry, type TaskType} from './scheduler.ts';

export class FeatureResults {
  private entries: Partial<Record<TaskType, Entry>> = {};
  private listeners = new Set<() => void>();
  private sequence = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.entries;

  accept(entry: Entry) {
    if (entry.status !== 'completed' && entry.status !== 'failed') return;
    this.entries = {...this.entries, [entry.type]:entry};
    this.listeners.forEach(listener => listener());
  }

  fail(type: TaskType, cause: unknown, input?: {title: string; source: string}) {
    const error = safeError(cause);
    this.accept({
      id: `feature-failure-${++this.sequence}`, type, title:input?.title || 'Could not complete the operation',
      source:input?.source ?? '', destination:'', status:'failed', error, stage:error, percent:null,
    });
  }
}
