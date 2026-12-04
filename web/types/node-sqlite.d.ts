declare module "node:sqlite" {
  export type SQLInputValue = null | number | bigint | string | NodeJS.ArrayBufferView

  export interface RunResult {
    lastInsertRowid: number | bigint
    changes: number | bigint
  }

  export interface StatementSync<
    TRow extends Record<string, unknown> = Record<string, unknown>,
  > {
    get(...namedOrPositionalParameters: SQLInputValue[]): TRow | undefined
    all(...namedOrPositionalParameters: SQLInputValue[]): TRow[]
    run(...namedOrPositionalParameters: SQLInputValue[]): RunResult
  }

  export interface DatabaseSyncOptions {
    open?: boolean
    readOnly?: boolean
    enableForeignKeyConstraints?: boolean
    timeout?: number
  }

  export class DatabaseSync {
    constructor(location: string, options?: DatabaseSyncOptions)
    open(): void
    close(): void
    exec(sql: string): void
    prepare<TRow extends Record<string, unknown> = Record<string, unknown>>(
      sql: string
    ): StatementSync<TRow>
  }
}
