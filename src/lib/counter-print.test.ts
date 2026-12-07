import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), put: vi.fn(), remove: vi.fn(), sync: vi.fn(), approval: undefined as string | undefined, clear: vi.fn(), rows: [] as { key: string; value: string }[] }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('./db', () => ({ getDb: () => ({ meta: { put: mocks.put, delete: mocks.remove, where: () => ({ startsWith: () => ({ toArray: async () => mocks.rows }) }) } }) }));
vi.mock('./terminal-actions', () => ({ getDeviceId: async () => 'counter-device', touchTerminal: vi.fn() }));
vi.mock('./app-mode', () => ({ currentDevice: () => 'desktop' }));
vi.mock('./cloud-sync', () => ({ syncCloudData: mocks.sync }));
vi.mock('./pin-gate', () => ({ currentPrintApproval: () => mocks.approval, clearPrintApproval: mocks.clear }));
import { flushCounterPrints, queueCounterPrint } from './counter-print';
import type { Order } from './types';
beforeEach(() => { vi.clearAllMocks(); mocks.rows = []; mocks.approval = undefined; });
it('retains waiter print requests when no counter is configured', async () => {
  mocks.rows = [{ key: 'counterPrint:one', value: JSON.stringify({ id: 'one', restaurant: 'r', kind: 'kot', payload: [] }) }];
  mocks.rpc.mockResolvedValue({ error: { message: 'No connected counter' } });
  await flushCounterPrints('r');
  expect(mocks.remove).not.toHaveBeenCalledWith('counterPrint:one');
  expect(mocks.put).toHaveBeenCalledWith({ key: 'counterPrintError', value: 'No connected counter' });
});
it('removes only acknowledged commands and never sends another restaurant requests', async () => {
  mocks.rows = ['r', 'other'].map((restaurant) => ({ key: 'counterPrint:' + restaurant, value: JSON.stringify({ id: restaurant, restaurant, kind: 'bill', payload: { billNo: 'TBX/26-27/0001' } }) }));
  mocks.rpc.mockResolvedValue({ error: null });
  await flushCounterPrints('r');
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith('enqueue_counter_print', { _id: 'r', _restaurant: 'r', _kind: 'bill', _payload: { billNo: 'TBX/26-27/0001' } });
  expect(mocks.remove).toHaveBeenCalledWith('counterPrint:r');
  expect(mocks.remove).not.toHaveBeenCalledWith('counterPrint:other');
  expect(mocks.sync).toHaveBeenCalledWith('r');
});
it('durably carries the waiter approval before clearing device memory', async () => {
  mocks.approval = 'waiter-print-approval';
  await queueCounterPrint('r', 'bill', { uid: 'bill-one', billNo: '' } as Order);
  const saved = mocks.put.mock.calls[0]?.[0] as { key: string; value: string } | undefined;
  expect(saved).toBeDefined();
  expect(JSON.parse(saved?.value ?? '{}')).toMatchObject({ restaurant: 'r', kind: 'bill', payload: { uid: 'bill-one', printApproval: 'waiter-print-approval' } });
  expect(mocks.clear).toHaveBeenCalledTimes(1);
  expect(mocks.put.mock.invocationCallOrder[0]).toBeLessThan(mocks.clear.mock.invocationCallOrder[0] ?? 0);
});
it('keeps a bill command when syncing fails before server enqueue', async () => {
  mocks.rows = [{ key: 'counterPrint:bill', value: JSON.stringify({ id: 'bill', restaurant: 'r', kind: 'bill', payload: { uid: 'bill-one' } }) }];
  mocks.sync.mockRejectedValueOnce(new Error('No connection'));
  await flushCounterPrints('r');
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.remove).not.toHaveBeenCalledWith('counterPrint:bill');
});