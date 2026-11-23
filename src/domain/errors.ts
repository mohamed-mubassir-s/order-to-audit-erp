export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

export class InvalidStateTransitionError extends DomainError {
  constructor(public readonly from: string, public readonly to: string) {
    super(`Cannot transition order status from '${from}' to '${to}'`);
    this.name = 'InvalidStateTransitionError';
  }
}

export class StockShortageError extends DomainError {
  constructor(
    public readonly sku: string,
    public readonly available: string,
    public readonly ordered: string,
    public readonly shortage: string
  ) {
    super(
      `Insufficient stock for ${sku}: Available ${available}, Ordered ${ordered}, Shortage ${shortage}. Reduce order quantity before approval.`
    );
    this.name = 'StockShortageError';
  }
}
