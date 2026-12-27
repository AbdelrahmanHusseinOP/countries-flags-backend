import neo4j, { type Driver, type ManagedTransaction, type RecordShape } from 'neo4j-driver';

import type { Logger } from '../logger.js';

export type QueryParams = Record<string, unknown>;

/** Counts the Cypher statements one GraphQL request sends, so N+1 problems are visible. */
export interface QueryStats {
  count: number;
}

export interface WriteTransaction {
  run<T extends RecordShape = RecordShape>(cypher: string, params?: QueryParams): Promise<T[]>;
}

/**
 * Per-request access to Neo4j. Every statement goes through here, so each one is parameterised,
 * counted and logged, and every session is closed in `finally`.
 */
export class Database {
  readonly stats: QueryStats = { count: 0 };

  constructor(
    private readonly driver: Driver,
    private readonly databaseName: string,
    private readonly log: Logger,
  ) {}

  async read<T extends RecordShape = RecordShape>(
    cypher: string,
    params: QueryParams = {},
  ): Promise<T[]> {
    const session = this.driver.session({
      database: this.databaseName,
      defaultAccessMode: neo4j.session.READ,
    });
    try {
      return await session.executeRead((tx) => this.run<T>(tx, cypher, params));
    } finally {
      await session.close();
    }
  }

  /** Runs `work` in a single write transaction. Any thrown error rolls the whole transaction back. */
  async write<T>(work: (tx: WriteTransaction) => Promise<T>): Promise<T> {
    const session = this.driver.session({
      database: this.databaseName,
      defaultAccessMode: neo4j.session.WRITE,
    });
    try {
      return await session.executeWrite((tx) =>
        work({ run: (cypher, params = {}) => this.run(tx, cypher, params) }),
      );
    } finally {
      await session.close();
    }
  }

  private async run<T extends RecordShape>(
    tx: ManagedTransaction,
    cypher: string,
    params: QueryParams,
  ): Promise<T[]> {
    this.stats.count += 1;
    const started = performance.now();
    const result = await tx.run<T>(cypher, params);
    this.log.debug(
      { cypher: cypher.replace(/\s+/g, ' ').trim(), durationMs: elapsed(started) },
      'cypher',
    );
    return result.records.map((record) => record.toObject());
  }
}

function elapsed(started: number): number {
  return Math.round((performance.now() - started) * 10) / 10;
}
