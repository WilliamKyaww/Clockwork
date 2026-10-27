import type { AuditEntryDto } from '@clockwork/shared';
import type { Database } from '../db/database.ts';
import { parseJson } from '../lib/json.ts';
import { nowIso } from '../lib/time.ts';
import { redactSecrets } from './redact.ts';

interface AuditRow {
  id: number;
  at: string;
  actor: string;
  action: string;
  subject_type: string | null;
  subject_id: string | null;
  details: string | null;
}

/**
 * Append-only record of who did what: configuration changes, permission
 * decisions, approvals and tool runs. Details are redacted and never include
 * message content or file contents.
 */
export class AuditLog {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  record(
    actor: string,
    action: string,
    subject?: { type: string; id: string },
    details?: Record<string, unknown>,
  ): void {
    this.db.run(
      `INSERT INTO audit_log (at, actor, action, subject_type, subject_id, details)
       VALUES (:at, :actor, :action, :subjectType, :subjectId, :details)`,
      {
        at: nowIso(),
        actor,
        action,
        subjectType: subject?.type ?? null,
        subjectId: subject?.id ?? null,
        details: details ? redactSecrets(JSON.stringify(details)).slice(0, 4000) : null,
      },
    );
  }

  recent(limit = 100, subject?: { type: string; id: string }): AuditEntryDto[] {
    const rows = subject
      ? this.db.all<AuditRow>(
          'SELECT * FROM audit_log WHERE subject_type = :type AND subject_id = :id ORDER BY id DESC LIMIT :limit',
          { type: subject.type, id: subject.id, limit },
        )
      : this.db.all<AuditRow>('SELECT * FROM audit_log ORDER BY id DESC LIMIT :limit', { limit });
    return rows.map((row) => ({
      id: row.id,
      at: row.at,
      actor: row.actor,
      action: row.action,
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      details: parseJson<Record<string, unknown> | null>(row.details, null),
    }));
  }
}
