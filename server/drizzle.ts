import type { DatabaseSync, StatementResultingChanges, StatementSync } from 'node:sqlite';
import { entityKind, is } from 'drizzle-orm/entity';
import { DefaultLogger, NoopLogger } from 'drizzle-orm/logger';
import type { Logger } from 'drizzle-orm/logger';
import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
} from 'drizzle-orm/relations';
import type { RelationalSchemaConfig, TablesRelationalConfig } from 'drizzle-orm/relations';
import { Column } from 'drizzle-orm/column';
import { fillPlaceholders, sql } from 'drizzle-orm/sql/sql';
import type { DriverValueDecoder, Query } from 'drizzle-orm/sql/sql';
import { SQL } from 'drizzle-orm/sql/sql';
import { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core/db';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core/dialect';
import {
  SQLitePreparedQuery,
  SQLiteSession,
  SQLiteTransaction,
} from 'drizzle-orm/sqlite-core/session';
import type {
  PreparedQueryConfig,
  SQLiteExecuteMethod,
  SQLiteTransactionConfig,
} from 'drizzle-orm/sqlite-core/session';
import type { SelectedFieldsOrdered } from 'drizzle-orm/sqlite-core/query-builders/select.types';

// Lightweight synchronous Drizzle ORM adapter for Node.js built-in `node:sqlite`.
// Requires zero native C++ addons (works cleanly on Node 22+ Linux & Node 24 Windows).

type SQLInputParam = string | number | bigint | Uint8Array | null;

function toSqliteParams(params: unknown[]): SQLInputParam[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (p instanceof Date) return p.toISOString();
    return p as SQLInputParam;
  });
}

function mapRow(
  columns: SelectedFieldsOrdered,
  row: unknown[],
  joinsNotNullableMap?: Record<string, boolean>
): Record<string, unknown> {
  const nullabilityMap: Record<string, boolean> = {};
  const result: Record<string, unknown> = {};

  for (let i = 0; i < columns.length; i += 1) {
    const { path, field } = columns[i];
    const rawValue = row[i];

    let value: unknown;
    if (is(field, Column)) {
      value = rawValue === null ? null : field.mapFromDriverValue(rawValue);
    } else if (is(field, SQL.Aliased)) {
      const dec = (field.sql as unknown as { decoder?: DriverValueDecoder<unknown, unknown> }).decoder;
      value = rawValue === null ? null : dec ? dec.mapFromDriverValue(rawValue) : rawValue;
    } else if (is(field, SQL)) {
      const dec = (field as unknown as { decoder?: DriverValueDecoder<unknown, unknown> }).decoder;
      value = rawValue === null ? null : dec ? dec.mapFromDriverValue(rawValue) : rawValue;
    } else {
      value = rawValue;
    }

    let cursor = result;
    for (let p = 0; p < path.length; p += 1) {
      const key = path[p];
      if (p === path.length - 1) {
        cursor[key] = value;
      } else {
        if (!cursor[key] || typeof cursor[key] !== 'object') {
          cursor[key] = {};
        }
        cursor = cursor[key] as Record<string, unknown>;
      }
    }

    if (joinsNotNullableMap && path.length > 1) {
      const tableKey = path[0];
      if (!(tableKey in nullabilityMap)) {
        nullabilityMap[tableKey] = true;
      }
      if (value !== null) {
        nullabilityMap[tableKey] = false;
      }
    }
  }

  if (joinsNotNullableMap) {
    for (const [tableKey, allNull] of Object.entries(nullabilityMap)) {
      if (allNull && !joinsNotNullableMap[tableKey]) {
        result[tableKey] = null;
      }
    }
  }

  return result;
}

class NodeSQLitePreparedQuery<
  T extends PreparedQueryConfig & { type: 'sync' } = PreparedQueryConfig & { type: 'sync' },
> extends SQLitePreparedQuery<T> {
  static readonly [entityKind] = 'NodeSQLitePreparedQuery';

  private stmt: StatementSync;
  private logger: Logger;
  private fields: SelectedFieldsOrdered | undefined;
  private _isResponseInArrayMode: boolean;
  private customResultMapper?: (rows: unknown[][]) => unknown;
  private joinsNotNullableMap?: Record<string, boolean>;

  constructor(
    stmt: StatementSync,
    query: Query,
    logger: Logger,
    fields: SelectedFieldsOrdered | undefined,
    executeMethod: SQLiteExecuteMethod,
    isResponseInArrayMode: boolean,
    customResultMapper?: (rows: unknown[][]) => unknown,
    joinsNotNullableMap?: Record<string, boolean>
  ) {
    super('sync', executeMethod, query);
    this.stmt = stmt;
    this.logger = logger;
    this.fields = fields;
    this._isResponseInArrayMode = isResponseInArrayMode;
    this.customResultMapper = customResultMapper;
    this.joinsNotNullableMap = joinsNotNullableMap;
  }

  override run(placeholderValues?: Record<string, unknown>): T['run'] {
    const params = toSqliteParams(fillPlaceholders(this.query.params, placeholderValues ?? {}));
    this.logger.logQuery(this.query.sql, params);
    return this.stmt.run(...params);
  }

  override all(placeholderValues?: Record<string, unknown>): T['all'] {
    const { fields, joinsNotNullableMap, query, logger, stmt, customResultMapper } = this;
    if (!fields && !customResultMapper) {
      const params = toSqliteParams(fillPlaceholders(query.params, placeholderValues ?? {}));
      logger.logQuery(query.sql, params);
      return stmt.all(...params);
    }
    const rows = this.values(placeholderValues) as unknown[][];
    if (customResultMapper) {
      return customResultMapper(rows);
    }
    return rows.map((row) => mapRow(fields!, row, joinsNotNullableMap));
  }

  override get(placeholderValues?: Record<string, unknown>): T['get'] {
    const params = toSqliteParams(fillPlaceholders(this.query.params, placeholderValues ?? {}));
    this.logger.logQuery(this.query.sql, params);
    const { fields, stmt, joinsNotNullableMap, customResultMapper } = this;
    if (!fields && !customResultMapper) {
      return stmt.get(...params);
    }
    stmt.setReturnArrays(true);
    let row: unknown[] | undefined;
    try {
      row = stmt.get(...params) as unknown[] | undefined;
    } finally {
      stmt.setReturnArrays(false);
    }
    if (!row) return undefined;
    if (customResultMapper) {
      return customResultMapper([row]);
    }
    return mapRow(fields!, row, joinsNotNullableMap);
  }

  override values(placeholderValues?: Record<string, unknown>): T['values'] {
    const params = toSqliteParams(fillPlaceholders(this.query.params, placeholderValues ?? {}));
    this.logger.logQuery(this.query.sql, params);
    this.stmt.setReturnArrays(true);
    try {
      return this.stmt.all(...params);
    } finally {
      this.stmt.setReturnArrays(false);
    }
  }

  /** @internal */
  isResponseInArrayMode(): boolean {
    return this._isResponseInArrayMode;
  }
}

class NodeSQLiteTransaction<
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
> extends SQLiteTransaction<'sync', StatementResultingChanges, TFullSchema, TSchema> {
  static readonly [entityKind] = 'NodeSQLiteTransaction';

  private txDialect: SQLiteSyncDialect;
  private txSession: SQLiteSession<'sync', StatementResultingChanges, TFullSchema, TSchema>;

  constructor(
    dialect: SQLiteSyncDialect,
    session: SQLiteSession<'sync', StatementResultingChanges, TFullSchema, TSchema>,
    schema: RelationalSchemaConfig<TSchema> | undefined,
    nestedIndex = 0
  ) {
    super('sync', dialect, session, schema, nestedIndex);
    this.txDialect = dialect;
    this.txSession = session;
  }

  override transaction<T>(
    transaction: (tx: NodeSQLiteTransaction<TFullSchema, TSchema>) => T
  ): T {
    const savepointName = `drizzle_sp_${this.nestedIndex}`;
    const tx = new NodeSQLiteTransaction<TFullSchema, TSchema>(
      this.txDialect,
      this.txSession,
      this.schema,
      this.nestedIndex + 1
    );
    this.txSession.run(sql.raw(`SAVEPOINT ${savepointName}`));
    try {
      const result = transaction(tx);
      this.txSession.run(sql.raw(`RELEASE SAVEPOINT ${savepointName}`));
      return result;
    } catch (err) {
      this.txSession.run(sql.raw(`ROLLBACK TO SAVEPOINT ${savepointName}`));
      this.txSession.run(sql.raw(`RELEASE SAVEPOINT ${savepointName}`));
      throw err;
    }
  }
}

class NodeSQLiteSession<
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
> extends SQLiteSession<'sync', StatementResultingChanges, TFullSchema, TSchema> {
  static readonly [entityKind] = 'NodeSQLiteSession';

  private client: DatabaseSync;
  private sessionDialect: SQLiteSyncDialect;
  private schema: RelationalSchemaConfig<TSchema> | undefined;
  private logger: Logger;

  constructor(
    client: DatabaseSync,
    dialect: SQLiteSyncDialect,
    schema: RelationalSchemaConfig<TSchema> | undefined,
    options: { logger?: Logger } = {}
  ) {
    super(dialect);
    this.client = client;
    this.sessionDialect = dialect;
    this.schema = schema;
    this.logger = options.logger ?? new NoopLogger();
  }

  override prepareQuery<T extends PreparedQueryConfig = PreparedQueryConfig>(
    query: Query,
    fields: SelectedFieldsOrdered | undefined,
    executeMethod: SQLiteExecuteMethod,
    isResponseInArrayMode: boolean,
    customResultMapper?: (rows: unknown[][]) => unknown
  ): SQLitePreparedQuery<T & { type: 'sync' }> {
    const stmt = this.client.prepare(query.sql);
    return new NodeSQLitePreparedQuery(
      stmt,
      query,
      this.logger,
      fields,
      executeMethod,
      isResponseInArrayMode,
      customResultMapper
    ) as unknown as SQLitePreparedQuery<T & { type: 'sync' }>;
  }

  override transaction<T>(
    transaction: (tx: NodeSQLiteTransaction<TFullSchema, TSchema>) => T,
    config: SQLiteTransactionConfig = {}
  ): T {
    const tx = new NodeSQLiteTransaction<TFullSchema, TSchema>(
      this.sessionDialect,
      this,
      this.schema
    );
    const behavior =
      config.behavior === 'exclusive'
        ? 'BEGIN EXCLUSIVE;'
        : config.behavior === 'deferred'
        ? 'BEGIN DEFERRED;'
        : 'BEGIN IMMEDIATE;';
    this.client.exec(behavior);
    try {
      const result = transaction(tx);
      this.client.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.client.exec('ROLLBACK;');
      } catch {
        // preserve original error
      }
      throw err;
    }
  }
}

export class NodeSQLiteDatabase<
  TSchema extends Record<string, unknown> = Record<string, never>,
> extends BaseSQLiteDatabase<
  'sync',
  StatementResultingChanges,
  TSchema
> {
  static readonly [entityKind] = 'NodeSQLiteDatabase';
  declare $client: DatabaseSync;
}

export function createNodeSqliteDrizzle<TSchema extends Record<string, unknown>>(
  client: DatabaseSync,
  options: { schema: TSchema; logger?: boolean | Logger }
): NodeSQLiteDatabase<TSchema> {
  const dialect = new SQLiteSyncDialect();
  const logger =
    options.logger === true
      ? new DefaultLogger()
      : options.logger === false || !options.logger
      ? undefined
      : options.logger;

  const tablesConfig = extractTablesRelationalConfig(
    options.schema,
    createTableRelationsHelpers
  );
  const schemaConfig: RelationalSchemaConfig<TablesRelationalConfig> = {
    fullSchema: options.schema,
    schema: tablesConfig.tables,
    tableNamesMap: tablesConfig.tableNamesMap,
  };

  const session = new NodeSQLiteSession(client, dialect, schemaConfig, { logger });
  const orm = new NodeSQLiteDatabase('sync', dialect, session, schemaConfig);
  orm.$client = client;
  return orm as unknown as NodeSQLiteDatabase<TSchema>;
}
