import { AccountError, type AccountStore } from '../net/account';
import { DenizError, newSave, refresh, run, view, type Args, type Op, type Reply, type Save } from './engine';

/** Where a game is kept: on the account's server, or on this device (trial, `?yerel`). */
export interface Backend {
  /** `trial`: one voyage that is not kept. */
  readonly kind: 'account' | 'device' | 'trial';
  call(op: Op, args?: Args): Promise<Reply>;
}

export class AccountBackend implements Backend {
  readonly kind = 'account';
  constructor(private store: Pick<AccountStore, 'rpc'>) {}

  async call(op: Op, args: Args = {}): Promise<Reply> {
    const res = (await this.store.rpc('deniz', { op, arg: args })) as Reply | null;
    if (!res?.save?.parts) throw new AccountError('Sunucudan beklenmeyen yanıt geldi.');
    return res;
  }
}

const KEY = 'mgb.deniz';

export class DeviceBackend implements Backend {
  private save: Save;

  constructor(
    readonly kind: 'device' | 'trial',
    private kv: Pick<Storage, 'getItem' | 'setItem'> | null = null,
    private now: () => number = Date.now,
  ) {
    this.save = newSave(now());
    if (kind === 'trial') this.save.wind = 1;
    try {
      const old = JSON.parse(kv?.getItem(KEY) ?? 'null') as Save | null;
      if (old?.parts) this.save = refresh(old, now());
    } catch {
      /* unreadable: start over */
    }
  }

  async call(op: Op, args: Args = {}): Promise<Reply> {
    const r = run(this.save, op, args, this.now(), Math.random);
    this.save = r.save;
    try {
      this.kv?.setItem(KEY, JSON.stringify(this.save));
    } catch {
      /* storage full or blocked */
    }
    return { save: view(r.save), out: r.out };
  }
}

export const errorText = (e: unknown) =>
  e instanceof DenizError || e instanceof AccountError ? e.message : 'Bir şeyler ters gitti, yeniden dene.';
