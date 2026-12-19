import type { TrustedSourceAdapter, TrustedSourceAdapterRegistry } from "./contracts.js";

export function trustedSourceAdapterKey(adapter: Pick<TrustedSourceAdapter<unknown>, "sourceDomain" | "eventType" | "schemaVersion">): string {
  return adapter.sourceDomain + ":" + adapter.eventType + ":" + adapter.schemaVersion;
}

/**
 * Immutable allowlist composed by trusted server startup code.
 * Callers can select only an already registered key; they cannot submit
 * verification metadata, policy scope or obligation direction.
 */
export class StaticTrustedSourceAdapterRegistry implements TrustedSourceAdapterRegistry {
  private readonly adapters = new Map<string, TrustedSourceAdapter<any>>();

  constructor(adapters: readonly TrustedSourceAdapter<any>[]) {
    for (const adapter of adapters) {
      const key = trustedSourceAdapterKey(adapter);
      if (this.adapters.has(key)) throw new Error("DUPLICATE_TRUSTED_SOURCE_ADAPTER");
      this.adapters.set(key, adapter);
    }
  }

  resolve<TCommand>(adapterKey: string): TrustedSourceAdapter<TCommand> {
    const adapter = this.adapters.get(adapterKey);
    if (!adapter) throw new Error("TRUSTED_SOURCE_ADAPTER_NOT_REGISTERED");
    return adapter as TrustedSourceAdapter<TCommand>;
  }
}
