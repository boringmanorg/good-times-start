import { supabase } from '@/lib/supabase-app';
import { getDb } from './db';
import { getDeviceId, touchTerminal } from './terminal-actions';
import { currentDevice } from './app-mode';
import type { Kot, Order } from './types';
import { clearPrintApproval, currentPrintApproval } from './pin-gate';

interface PendingPrint { id: string; restaurant: string; kind: 'bill' | 'kot'; payload: Order | Kot[] }
const PREFIX = 'counterPrint:';
let flushing = false;

/** Explicit commands have their own durable outbox; order mirrors never print. */
export async function queueCounterPrint(restaurant: string, kind: PendingPrint['kind'], payload: PendingPrint['payload']): Promise<void> {
  const approval = kind === 'bill' ? currentPrintApproval() : undefined;
  const savedPayload = kind === 'bill' && !Array.isArray(payload) && approval ? { ...payload, printApproval: approval } : payload;
  const job: PendingPrint = { id: crypto.randomUUID(), restaurant, kind, payload: savedPayload };
  await getDb().meta.put({ key: PREFIX + job.id, value: JSON.stringify(job) });
  if (approval) clearPrintApproval();
  void flushCounterPrints(restaurant);
}

export async function flushCounterPrints(restaurant: string): Promise<void> {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    const rows = await getDb().meta.where('key').startsWith(PREFIX).toArray();
    for (const row of rows) {
      if (typeof row.value !== 'string') continue;
      const job = JSON.parse(row.value) as PendingPrint;
      if (job.restaurant !== restaurant) continue;
      if (job.kind === 'bill') {
        const { syncCloudData } = await import('./cloud-sync');
        await syncCloudData(restaurant);
      }
      const { error } = await supabase.rpc('enqueue_counter_print', { _id: job.id, _restaurant: restaurant, _kind: job.kind, _payload: JSON.parse(JSON.stringify(job.payload)) });
      if (error) throw new Error(error.message);
      await getDb().meta.delete(row.key);
      void import('./terminal-signal').then((m) => m.broadcastPrintWaiting());
    }
    await getDb().meta.delete('counterPrintError');
  } catch (error) {
    await getDb().meta.put({ key: 'counterPrintError', value: error instanceof Error ? error.message : 'Counter printing connection unavailable' });
  } finally { flushing = false; }
}

export interface CounterState { main: string | null; isMain: boolean; counterNo: number | null }

function readCounterState(data: unknown): CounterState {
  const d = (data ?? {}) as Partial<CounterState>;
  return { main: typeof d.main === 'string' ? d.main : null, isMain: d.isMain === true, counterNo: typeof d.counterNo === 'number' ? d.counterNo : null };
}

/** What this device is (main counter, an extra counter or neither), from the cloud. */
export async function loadCounterState(restaurant: string): Promise<CounterState> {
  const { data, error } = await supabase.rpc('counter_state' as never, { _restaurant: restaurant, _device: await getDeviceId() } as never);
  if (error) throw new Error((error as { message: string }).message);
  return readCounterState(data);
}

/** Accept this device as the main counter or an extra one, and get it ready to bill without internet. */
export async function setCounter(restaurant: string, choice: 'main' | 'extra'): Promise<CounterState> {
  await touchTerminal(restaurant, 'pos', currentDevice());
  const { data, error } = await supabase.rpc('set_counter' as never, { _restaurant: restaurant, _device: await getDeviceId(), _choice: choice } as never);
  if (error) throw new Error((error as { message: string }).message);
  const { refreshNumberingState } = await import('./restaurant-numbering');
  await refreshNumberingState();
  window.dispatchEvent(new CustomEvent(COUNTER_CHANGED_EVENT));
  return readCounterState(data);
}
export const COUNTER_CHANGED_EVENT = 'xtsy:counter-changed';
