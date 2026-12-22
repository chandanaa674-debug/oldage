import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { config, getDateOffsetIso, getTodayIso } from '../config.ts';
import { checkAllergyMatches } from '../services/allergyCheck.ts';
import { generateSessionToken, hashPassword, hashSessionToken, verifyPassword } from '../services/password.ts';
import { getDb } from './sqlite.ts';
import type {
  AuditLog,
  AuthUser,
  Caretaker,
  DashboardSummary,
  Doctor,
  DoseLog,
  DoseStatus,
  FoodTiming,
  Medicine,
  Patient,
  PatientAllergy,
  PatientDisease,
  PatientFullProfile,
  ScheduledDoseItem,
  SeverityLevel,
  ShiftType,
  UserRecord,
  UserRole,
} from './types.ts';

type SqlRow = Record<string, unknown>;

function mapDoctor(row: SqlRow): Doctor {
  return {
    id: String(row.id),
    name: String(row.name),
    specialty: String(row.specialty || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    clinic: String(row.clinic || ''),
    notes: String(row.notes || ''),
    createdAt: String(row.created_at),
  };
}

function mapCaretaker(row: SqlRow): Caretaker {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone),
    address: String(row.address || ''),
    shift: String(row.shift) as ShiftType,
    joiningDate: String(row.joining_date),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    active: Boolean(row.active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPatient(row: SqlRow): Patient {
  return {
    id: String(row.id),
    name: String(row.name),
    age: Number(row.age),
    gender: String(row.gender) as Patient['gender'],
    bloodGroup: String(row.blood_group || ''),
    roomNumber: String(row.room_number),
    bedNumber: String(row.bed_number),
    admissionDate: String(row.admission_date),
    emergencyContactName: String(row.emergency_contact_name),
    emergencyContactPhone: String(row.emergency_contact_phone),
    familyContactName: String(row.family_contact_name || ''),
    familyContactPhone: String(row.family_contact_phone || ''),
    doctorId: row.doctor_id ? String(row.doctor_id) : null,
    caretakerId: row.caretaker_id ? String(row.caretaker_id) : null,
    doctorName: row.doctor_name ? String(row.doctor_name) : null,
    caretakerName: row.caretaker_name ? String(row.caretaker_name) : null,
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    status: String(row.status) as Patient['status'],
    notes: String(row.notes || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapDisease(row: SqlRow): PatientDisease {
  return {
    id: String(row.id),
    patientId: String(row.patient_id),
    name: String(row.name),
    diagnosedDate: String(row.diagnosed_date || ''),
    severity: String(row.severity) as SeverityLevel,
    notes: String(row.notes || ''),
    reportFileKey: row.report_file_key ? String(row.report_file_key) : null,
    reportFileName: row.report_file_name ? String(row.report_file_name) : null,
    reportMimeType: row.report_mime_type ? String(row.report_mime_type) : null,
    createdAt: String(row.created_at),
  };
}

function mapAllergy(row: SqlRow): PatientAllergy {
  return {
    id: String(row.id),
    patientId: String(row.patient_id),
    allergen: String(row.allergen),
    reaction: String(row.reaction || ''),
    severity: String(row.severity) as SeverityLevel,
    notes: String(row.notes || ''),
    createdAt: String(row.created_at),
  };
}

function parseTimingJson(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    }
  } catch {
    // Fallback to empty schedule
  }
  return [];
}

function mapMedicine(row: SqlRow): Medicine {
  return {
    id: String(row.id),
    patientId: String(row.patient_id),
    patientName: row.patient_name ? String(row.patient_name) : undefined,
    roomNumber: row.room_number ? String(row.room_number) : undefined,
    bedNumber: row.bed_number ? String(row.bed_number) : undefined,
    name: String(row.name),
    dosage: String(row.dosage),
    timing: parseTimingJson(row.timing_json),
    foodTiming: String(row.food_timing) as FoodTiming,
    startDate: String(row.start_date),
    endDate: row.end_date ? String(row.end_date) : null,
    expiryDate: row.expiry_date ? String(row.expiry_date) : null,
    doctorId: row.doctor_id ? String(row.doctor_id) : null,
    doctorName: row.doctor_name ? String(row.doctor_name) : null,
    stockQuantity: Number(row.stock_quantity),
    lowStockThreshold: Number(row.low_stock_threshold),
    instructions: String(row.instructions || ''),
    active: Boolean(row.active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapDoseLog(row: SqlRow): DoseLog {
  return {
    id: String(row.id),
    patientId: String(row.patient_id),
    medicineId: String(row.medicine_id),
    scheduledDate: String(row.scheduled_date),
    scheduledTime: String(row.scheduled_time),
    status: String(row.status) as DoseStatus,
    recordedAt: String(row.recorded_at),
    recordedByUserId: String(row.recorded_by_user_id),
    recordedByName: String(row.recorded_by_name),
    reason: String(row.reason || ''),
    allergyOverrideNote: String(row.allergy_override_note || ''),
  };
}

function mapAuditLog(row: SqlRow): AuditLog {
  let details: Record<string, unknown> | null = null;
  if (row.details_json) {
    try {
      details = JSON.parse(String(row.details_json)) as Record<string, unknown>;
    } catch {
      details = null;
    }
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userName: String(row.user_name),
    userRole: String(row.user_role) as UserRole,
    action: String(row.action),
    entityType: String(row.entity_type),
    entityId: String(row.entity_id),
    summary: String(row.summary),
    details,
    createdAt: String(row.created_at),
  };
}

export class ConflictError extends Error {
  statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class NotFoundError extends Error {
  statusCode = 404;
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ForbiddenError extends Error {
  statusCode = 403;
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export class ValidationError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * SqliteRepository encapsulates every SQLite read and write.
 * To migrate to Firestore + Firebase Auth later, implement a FirestoreRepository
 * with the same public method signatures.
 */
export class SqliteRepository {
  private get db(): DatabaseSync {
    return getDb();
  }

  // ---------- Audit Logging ----------
  logAudit(
    actor: Pick<AuthUser, 'id' | 'name' | 'role'>,
    action: string,
    entityType: string,
    entityId: string,
    summary: string,
    details?: Record<string, unknown>
  ): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, user_id, user_name, user_role, action, entity_type, entity_id, summary, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        actor.id,
        actor.name,
        actor.role,
        action,
        entityType,
        entityId,
        summary,
        details ? JSON.stringify(details) : null,
        new Date().toISOString()
      );
  }

  listAuditLogs(filters?: { entityType?: string; search?: string; limit?: number }): AuditLog[] {
    const clauses: string[] = [];
    const params: (string | number)[] = [];
    if (filters?.entityType && filters.entityType !== 'all') {
      clauses.push('entity_type = ?');
      params.push(filters.entityType);
    }
    if (filters?.search && filters.search.trim()) {
      const q = `%${filters.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(summary) LIKE ? OR LOWER(user_name) LIKE ? OR LOWER(action) LIKE ?)');
      params.push(q, q, q);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number(filters?.limit) || 150, 1), 500);
    params.push(limit);
    const rows = this.db
      .prepare(`SELECT * FROM audit_logs ${whereSql} ORDER BY created_at DESC LIMIT ?`)
      .all(...params) as SqlRow[];
    return rows.map(mapAuditLog);
  }

  // ---------- Auth & Setup ----------
  hasAdminAccount(): boolean {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`)
      .get() as { cnt: number };
    return Number(row.cnt) > 0;
  }

  countUsers(): number {
    const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM users`).get() as { cnt: number };
    return Number(row.cnt);
  }

  createUser(input: {
    email: string;
    password: string;
    role: UserRole;
    name: string;
    caretakerId?: string | null;
    active?: boolean;
  }): UserRecord {
    const emailNorm = input.email.trim().toLowerCase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const passwordHash = hashPassword(input.password);
    this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, role, name, caretaker_id, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, emailNorm, passwordHash, input.role, input.name.trim(), input.caretakerId || null, input.active === false ? 0 : 1, now);
    return {
      id,
      email: emailNorm,
      passwordHash,
      role: input.role,
      name: input.name.trim(),
      caretakerId: input.caretakerId || null,
      active: input.active !== false,
      createdAt: now,
    };
  }

  createSession(userId: string): { token: string; expiresAt: string } {
    // Clean expired sessions opportunistically
    this.db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`).run(new Date().toISOString());

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const now = new Date();
    const expires = new Date(now.getTime() + config.sessionTtlHours * 3600 * 1000);
    this.db
      .prepare(`INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
      .run(tokenHash, userId, expires.toISOString(), now.toISOString());
    return { token, expiresAt: expires.toISOString() };
  }

  deleteSession(token: string): void {
    const tokenHash = hashSessionToken(token);
    this.db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
  }

  authenticateSession(token: string): AuthUser | null {
    if (!token) return null;
    const tokenHash = hashSessionToken(token);
    const row = this.db
      .prepare(
        `SELECT u.id, u.email, u.role, u.name, u.caretaker_id, u.active, c.photo_url
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN caretakers c ON c.id = u.caretaker_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`
      )
      .get(tokenHash, new Date().toISOString()) as SqlRow | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      role: String(row.role) as UserRole,
      name: String(row.name),
      caretakerId: row.caretaker_id ? String(row.caretaker_id) : null,
      active: Boolean(row.active),
      photoUrl: row.photo_url ? String(row.photo_url) : null,
    };
  }

  verifyLogin(email: string, password: string): AuthUser | null {
    const emailNorm = email.trim().toLowerCase();
    const row = this.db
      .prepare(
        `SELECT u.*, c.photo_url
         FROM users u
         LEFT JOIN caretakers c ON c.id = u.caretaker_id
         WHERE u.email = ?`
      )
      .get(emailNorm) as SqlRow | undefined;
    if (!row || !row.active) return null;
    if (!verifyPassword(password, String(row.password_hash))) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      role: String(row.role) as UserRole,
      name: String(row.name),
      caretakerId: row.caretaker_id ? String(row.caretaker_id) : null,
      active: Boolean(row.active),
      photoUrl: row.photo_url ? String(row.photo_url) : null,
    };
  }

  // ---------- Helpers for Caretaker Scope ----------
  ensurePatientAccess(actor: AuthUser, patientId: string): Patient {
    const row = this.db
      .prepare(
        `SELECT p.*, d.name AS doctor_name, c.name AS caretaker_name
         FROM patients p
         LEFT JOIN doctors d ON d.id = p.doctor_id
         LEFT JOIN caretakers c ON c.id = p.caretaker_id
         WHERE p.id = ?`
      )
      .get(patientId) as SqlRow | undefined;
    if (!row) {
      throw new NotFoundError('Resident record not found.');
    }
    const patient = mapPatient(row);
    if (actor.role === 'caretaker' && patient.caretakerId !== actor.caretakerId) {
      throw new ForbiddenError('You can only access residents assigned to you.');
    }
    return patient;
  }

  // ---------- Doctors ----------
  listDoctors(): Doctor[] {
    const rows = this.db.prepare(`SELECT * FROM doctors ORDER BY name ASC`).all() as SqlRow[];
    return rows.map(mapDoctor);
  }

  createDoctor(actor: AuthUser, data: Omit<Doctor, 'id' | 'createdAt'>): Doctor {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO doctors (id, name, specialty, phone, email, clinic, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, data.name.trim(), data.specialty.trim(), data.phone.trim(), data.email.trim(), data.clinic.trim(), data.notes.trim(), now);
    this.logAudit(actor, 'CREATE_DOCTOR', 'doctor', id, `Added doctor record: ${data.name.trim()}`);
    return { ...data, id, name: data.name.trim(), createdAt: now };
  }

  updateDoctor(actor: AuthUser, id: string, data: Omit<Doctor, 'id' | 'createdAt'>): Doctor {
    const existing = this.db.prepare(`SELECT * FROM doctors WHERE id = ?`).get(id) as SqlRow | undefined;
    if (!existing) throw new NotFoundError('Doctor record not found.');
    this.db
      .prepare(
        `UPDATE doctors SET name = ?, specialty = ?, phone = ?, email = ?, clinic = ?, notes = ? WHERE id = ?`
      )
      .run(data.name.trim(), data.specialty.trim(), data.phone.trim(), data.email.trim(), data.clinic.trim(), data.notes.trim(), id);
    this.logAudit(actor, 'UPDATE_DOCTOR', 'doctor', id, `Updated doctor record: ${data.name.trim()}`);
    return { ...data, id, name: data.name.trim(), createdAt: String(existing.created_at) };
  }

  deleteDoctor(actor: AuthUser, id: string): void {
    const existing = this.db.prepare(`SELECT * FROM doctors WHERE id = ?`).get(id) as SqlRow | undefined;
    if (!existing) throw new NotFoundError('Doctor record not found.');
    this.db.prepare(`DELETE FROM doctors WHERE id = ?`).run(id);
    this.logAudit(actor, 'DELETE_DOCTOR', 'doctor', id, `Deleted doctor record: ${String(existing.name)}`);
  }

  // ---------- Caretakers ----------
  listCaretakers(): Caretaker[] {
    const rows = this.db.prepare(`SELECT * FROM caretakers ORDER BY active DESC, name ASC`).all() as SqlRow[];
    const assignments = this.db
      .prepare(`SELECT caretaker_id, name FROM patients WHERE status = 'Active' AND caretaker_id IS NOT NULL ORDER BY name ASC`)
      .all() as Array<{ caretaker_id: string; name: string }>;
    const loginRows = this.db
      .prepare(`SELECT caretaker_id FROM users WHERE caretaker_id IS NOT NULL`)
      .all() as Array<{ caretaker_id: string }>;
    const loginSet = new Set(loginRows.map((r) => r.caretaker_id));

    return rows.map((row) => {
      const ct = mapCaretaker(row);
      const assigned = assignments.filter((a) => a.caretaker_id === ct.id).map((a) => a.name);
      return {
        ...ct,
        assignedPatientCount: assigned.length,
        assignedPatientNames: assigned,
        hasLogin: loginSet.has(ct.id),
      };
    });
  }

  createCaretaker(
    actor: AuthUser,
    data: {
      name: string;
      email: string;
      phone: string;
      address: string;
      shift: ShiftType;
      joiningDate: string;
      photoUrl?: string | null;
      active: boolean;
      password?: string;
    }
  ): Caretaker {
    const emailNorm = data.email.trim().toLowerCase();
    const exists = this.db.prepare(`SELECT id FROM caretakers WHERE LOWER(email) = ?`).get(emailNorm);
    if (exists) throw new ConflictError('A caretaker with this email already exists.');

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO caretakers (id, name, email, phone, address, shift, joining_date, photo_url, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          data.name.trim(),
          emailNorm,
          data.phone.trim(),
          data.address.trim(),
          data.shift,
          data.joiningDate,
          data.photoUrl || null,
          data.active ? 1 : 0,
          now,
          now
        );

      if (data.password && data.password.length >= 8) {
        const userExists = this.db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(emailNorm);
        if (userExists) {
          throw new ConflictError('A login account with this email already exists.');
        }
        this.createUser({
          email: emailNorm,
          password: data.password,
          role: 'caretaker',
          name: data.name.trim(),
          caretakerId: id,
          active: data.active,
        });
      }

      this.logAudit(actor, 'CREATE_CARETAKER', 'caretaker', id, `Added caretaker: ${data.name.trim()} (${data.shift} shift)`);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      id,
      name: data.name.trim(),
      email: emailNorm,
      phone: data.phone.trim(),
      address: data.address.trim(),
      shift: data.shift,
      joiningDate: data.joiningDate,
      photoUrl: data.photoUrl || null,
      active: data.active,
      assignedPatientCount: 0,
      assignedPatientNames: [],
      hasLogin: Boolean(data.password && data.password.length >= 8),
      createdAt: now,
      updatedAt: now,
    };
  }

  updateCaretaker(
    actor: AuthUser,
    id: string,
    data: {
      name: string;
      email: string;
      phone: string;
      address: string;
      shift: ShiftType;
      joiningDate: string;
      active: boolean;
      newPassword?: string;
    }
  ): Caretaker {
    const existing = this.db.prepare(`SELECT * FROM caretakers WHERE id = ?`).get(id) as SqlRow | undefined;
    if (!existing) throw new NotFoundError('Caretaker not found.');

    const emailNorm = data.email.trim().toLowerCase();
    const conflict = this.db
      .prepare(`SELECT id FROM caretakers WHERE LOWER(email) = ? AND id != ?`)
      .get(emailNorm, id);
    if (conflict) throw new ConflictError('Another caretaker already uses this email.');

    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `UPDATE caretakers
           SET name = ?, email = ?, phone = ?, address = ?, shift = ?, joining_date = ?, active = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(data.name.trim(), emailNorm, data.phone.trim(), data.address.trim(), data.shift, data.joiningDate, data.active ? 1 : 0, now, id);

      const linkedUser = this.db.prepare(`SELECT * FROM users WHERE caretaker_id = ?`).get(id) as SqlRow | undefined;
      if (linkedUser) {
        this.db
          .prepare(`UPDATE users SET name = ?, email = ?, active = ? WHERE id = ?`)
          .run(data.name.trim(), emailNorm, data.active ? 1 : 0, String(linkedUser.id));
        if (data.newPassword && data.newPassword.length >= 8) {
          this.db
            .prepare(`UPDATE users SET password_hash = ? WHERE id = ?`)
            .run(hashPassword(data.newPassword), String(linkedUser.id));
          this.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(String(linkedUser.id));
        }
        if (!data.active) {
          this.db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(String(linkedUser.id));
        }
      } else if (data.newPassword && data.newPassword.length >= 8) {
        this.createUser({
          email: emailNorm,
          password: data.newPassword,
          role: 'caretaker',
          name: data.name.trim(),
          caretakerId: id,
          active: data.active,
        });
      }

      this.logAudit(
        actor,
        'UPDATE_CARETAKER',
        'caretaker',
        id,
        `Updated caretaker: ${data.name.trim()} (${data.active ? 'Active' : 'Inactive'})`
      );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updated = this.listCaretakers().find((c) => c.id === id);
    if (!updated) throw new NotFoundError('Caretaker not found.');
    return updated;
  }

  updateCaretakerPhoto(actor: AuthUser, id: string, photoUrl: string): Caretaker {
    const existing = this.db.prepare(`SELECT * FROM caretakers WHERE id = ?`).get(id) as SqlRow | undefined;
    if (!existing) throw new NotFoundError('Caretaker not found.');
    this.db
      .prepare(`UPDATE caretakers SET photo_url = ?, updated_at = ? WHERE id = ?`)
      .run(photoUrl, new Date().toISOString(), id);
    this.logAudit(actor, 'UPLOAD_PHOTO', 'caretaker', id, `Updated profile photo for caretaker ${String(existing.name)}`);
    const updated = this.listCaretakers().find((c) => c.id === id);
    if (!updated) throw new NotFoundError('Caretaker not found.');
    return updated;
  }

  // ---------- Patients ----------
  listPatients(actor: AuthUser): Patient[] {
    const baseSql = `
      SELECT p.*, d.name AS doctor_name, c.name AS caretaker_name
      FROM patients p
      LEFT JOIN doctors d ON d.id = p.doctor_id
      LEFT JOIN caretakers c ON c.id = p.caretaker_id
    `;
    const rows =
      actor.role === 'caretaker'
        ? (this.db
            .prepare(`${baseSql} WHERE p.caretaker_id = ? ORDER BY p.status ASC, p.room_number ASC, p.name ASC`)
            .all(actor.caretakerId || '__none__') as SqlRow[])
        : (this.db
            .prepare(`${baseSql} ORDER BY p.status ASC, p.room_number ASC, p.name ASC`)
            .all() as SqlRow[]);

    const allergiesAll = this.db.prepare(`SELECT * FROM patient_allergies ORDER BY severity DESC, allergen ASC`).all() as SqlRow[];
    const diseasesAll = this.db.prepare(`SELECT * FROM patient_diseases ORDER BY severity DESC, name ASC`).all() as SqlRow[];

    return rows.map((row) => {
      const p = mapPatient(row);
      return {
        ...p,
        allergies: allergiesAll.filter((a) => String(a.patient_id) === p.id).map(mapAllergy),
        diseases: diseasesAll.filter((d) => String(d.patient_id) === p.id).map(mapDisease),
      };
    });
  }

  getPatientFullProfile(actor: AuthUser, patientId: string): PatientFullProfile {
    const patient = this.ensurePatientAccess(actor, patientId);
    const doctorRow = patient.doctorId
      ? (this.db.prepare(`SELECT * FROM doctors WHERE id = ?`).get(patient.doctorId) as SqlRow | undefined)
      : undefined;
    const caretakerRow = patient.caretakerId
      ? (this.db.prepare(`SELECT * FROM caretakers WHERE id = ?`).get(patient.caretakerId) as SqlRow | undefined)
      : undefined;

    const diseases = (
      this.db.prepare(`SELECT * FROM patient_diseases WHERE patient_id = ? ORDER BY created_at DESC`).all(patientId) as SqlRow[]
    ).map(mapDisease);

    const allergies = (
      this.db.prepare(`SELECT * FROM patient_allergies WHERE patient_id = ? ORDER BY severity DESC, allergen ASC`).all(patientId) as SqlRow[]
    ).map(mapAllergy);

    const medicines = (
      this.db
        .prepare(
          `SELECT m.*, d.name AS doctor_name
           FROM medicines m
           LEFT JOIN doctors d ON d.id = m.doctor_id
           WHERE m.patient_id = ?
           ORDER BY m.active DESC, m.name ASC`
        )
        .all(patientId) as SqlRow[]
    ).map((row) => {
      const med = mapMedicine(row);
      return { ...med, allergyWarnings: checkAllergyMatches(med.name, allergies) };
    });

    const recentDoseLogs = (
      this.db
        .prepare(
          `SELECT dl.*, m.name AS medicine_name, m.dosage
           FROM dose_logs dl
           JOIN medicines m ON m.id = dl.medicine_id
           WHERE dl.patient_id = ?
           ORDER BY dl.scheduled_date DESC, dl.scheduled_time DESC, dl.recorded_at DESC
           LIMIT 100`
        )
        .all(patientId) as SqlRow[]
    ).map((row) => ({
      ...mapDoseLog(row),
      medicineName: String(row.medicine_name),
      dosage: String(row.dosage),
    }));

    return {
      patient: { ...patient, allergies, diseases },
      doctor: doctorRow ? mapDoctor(doctorRow) : null,
      caretaker: caretakerRow ? mapCaretaker(caretakerRow) : null,
      diseases,
      allergies,
      medicines,
      recentDoseLogs,
    };
  }

  createPatient(
    actor: AuthUser,
    data: {
      name: string;
      age: number;
      gender: Patient['gender'];
      bloodGroup: string;
      roomNumber: string;
      bedNumber: string;
      admissionDate: string;
      emergencyContactName: string;
      emergencyContactPhone: string;
      familyContactName: string;
      familyContactPhone: string;
      doctorId: string | null;
      caretakerId: string | null;
      status: Patient['status'];
      notes: string;
    }
  ): Patient {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO patients (
          id, name, age, gender, blood_group, room_number, bed_number, admission_date,
          emergency_contact_name, emergency_contact_phone, family_contact_name, family_contact_phone,
          doctor_id, caretaker_id, photo_url, status, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
      )
      .run(
        id,
        data.name.trim(),
        Math.round(data.age),
        data.gender,
        data.bloodGroup.trim(),
        data.roomNumber.trim(),
        data.bedNumber.trim(),
        data.admissionDate,
        data.emergencyContactName.trim(),
        data.emergencyContactPhone.trim(),
        data.familyContactName.trim(),
        data.familyContactPhone.trim(),
        data.doctorId || null,
        data.caretakerId || null,
        data.status,
        data.notes.trim(),
        now,
        now
      );
    this.logAudit(
      actor,
      'CREATE_PATIENT',
      'patient',
      id,
      `Admitted resident: ${data.name.trim()} (Room ${data.roomNumber.trim()}, Bed ${data.bedNumber.trim()})`
    );
    return this.ensurePatientAccess(actor, id);
  }

  updatePatient(
    actor: AuthUser,
    id: string,
    data: {
      name: string;
      age: number;
      gender: Patient['gender'];
      bloodGroup: string;
      roomNumber: string;
      bedNumber: string;
      admissionDate: string;
      emergencyContactName: string;
      emergencyContactPhone: string;
      familyContactName: string;
      familyContactPhone: string;
      doctorId: string | null;
      caretakerId: string | null;
      status: Patient['status'];
      notes: string;
    }
  ): Patient {
    this.ensurePatientAccess(actor, id);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE patients SET
          name = ?, age = ?, gender = ?, blood_group = ?, room_number = ?, bed_number = ?,
          admission_date = ?, emergency_contact_name = ?, emergency_contact_phone = ?,
          family_contact_name = ?, family_contact_phone = ?, doctor_id = ?, caretaker_id = ?,
          status = ?, notes = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        data.name.trim(),
        Math.round(data.age),
        data.gender,
        data.bloodGroup.trim(),
        data.roomNumber.trim(),
        data.bedNumber.trim(),
        data.admissionDate,
        data.emergencyContactName.trim(),
        data.emergencyContactPhone.trim(),
        data.familyContactName.trim(),
        data.familyContactPhone.trim(),
        data.doctorId || null,
        data.caretakerId || null,
        data.status,
        data.notes.trim(),
        now,
        id
      );
    this.logAudit(actor, 'UPDATE_PATIENT', 'patient', id, `Updated resident profile: ${data.name.trim()}`);
    return this.ensurePatientAccess(actor, id);
  }

  updatePatientPhoto(actor: AuthUser, id: string, photoUrl: string): Patient {
    const patient = this.ensurePatientAccess(actor, id);
    this.db
      .prepare(`UPDATE patients SET photo_url = ?, updated_at = ? WHERE id = ?`)
      .run(photoUrl, new Date().toISOString(), id);
    this.logAudit(actor, 'UPLOAD_PHOTO', 'patient', id, `Updated profile photo for resident ${patient.name}`);
    return this.ensurePatientAccess(actor, id);
  }

  // ---------- Diseases ----------
  addDisease(
    actor: AuthUser,
    patientId: string,
    data: { name: string; diagnosedDate: string; severity: SeverityLevel; notes: string }
  ): PatientDisease {
    const patient = this.ensurePatientAccess(actor, patientId);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO patient_diseases (id, patient_id, name, diagnosed_date, severity, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, patientId, data.name.trim(), data.diagnosedDate, data.severity, data.notes.trim(), now);
    this.logAudit(actor, 'ADD_DISEASE', 'disease', id, `Added condition "${data.name.trim()}" (${data.severity}) for ${patient.name}`);
    return {
      id,
      patientId,
      name: data.name.trim(),
      diagnosedDate: data.diagnosedDate,
      severity: data.severity,
      notes: data.notes.trim(),
      reportFileKey: null,
      reportFileName: null,
      reportMimeType: null,
      createdAt: now,
    };
  }

  getDiseaseById(id: string): PatientDisease | null {
    const row = this.db.prepare(`SELECT * FROM patient_diseases WHERE id = ?`).get(id) as SqlRow | undefined;
    return row ? mapDisease(row) : null;
  }

  attachDiseaseReport(
    actor: AuthUser,
    diseaseId: string,
    storageKey: string,
    originalName: string,
    mimeType: string
  ): PatientDisease {
    const disease = this.getDiseaseById(diseaseId);
    if (!disease) throw new NotFoundError('Condition record not found.');
    const patient = this.ensurePatientAccess(actor, disease.patientId);
    this.db
      .prepare(`UPDATE patient_diseases SET report_file_key = ?, report_file_name = ?, report_mime_type = ? WHERE id = ?`)
      .run(storageKey, originalName, mimeType, diseaseId);
    this.logAudit(actor, 'UPLOAD_REPORT', 'disease', diseaseId, `Uploaded medical report "${originalName}" for ${patient.name} (${disease.name})`);
    return this.getDiseaseById(diseaseId)!;
  }

  deleteDisease(actor: AuthUser, diseaseId: string): PatientDisease {
    const disease = this.getDiseaseById(diseaseId);
    if (!disease) throw new NotFoundError('Condition record not found.');
    const patient = this.ensurePatientAccess(actor, disease.patientId);
    this.db.prepare(`DELETE FROM patient_diseases WHERE id = ?`).run(diseaseId);
    this.logAudit(actor, 'DELETE_DISEASE', 'disease', diseaseId, `Removed condition "${disease.name}" for ${patient.name}`);
    return disease;
  }

  // ---------- Allergies ----------
  addAllergy(
    actor: AuthUser,
    patientId: string,
    data: { allergen: string; reaction: string; severity: SeverityLevel; notes: string }
  ): PatientAllergy {
    const patient = this.ensurePatientAccess(actor, patientId);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO patient_allergies (id, patient_id, allergen, reaction, severity, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, patientId, data.allergen.trim(), data.reaction.trim(), data.severity, data.notes.trim(), now);
    this.logAudit(
      actor,
      'ADD_ALLERGY',
      'allergy',
      id,
      `Recorded allergy "${data.allergen.trim()}" (${data.severity}) for ${patient.name}`
    );
    return {
      id,
      patientId,
      allergen: data.allergen.trim(),
      reaction: data.reaction.trim(),
      severity: data.severity,
      notes: data.notes.trim(),
      createdAt: now,
    };
  }

  deleteAllergy(actor: AuthUser, allergyId: string): void {
    const row = this.db.prepare(`SELECT * FROM patient_allergies WHERE id = ?`).get(allergyId) as SqlRow | undefined;
    if (!row) throw new NotFoundError('Allergy record not found.');
    const allergy = mapAllergy(row);
    const patient = this.ensurePatientAccess(actor, allergy.patientId);
    this.db.prepare(`DELETE FROM patient_allergies WHERE id = ?`).run(allergyId);
    this.logAudit(actor, 'DELETE_ALLERGY', 'allergy', allergyId, `Removed allergy "${allergy.allergen}" for ${patient.name}`);
  }

  // ---------- Medicines ----------
  listMedicines(actor: AuthUser, filters?: { patientId?: string }): Medicine[] {
    const clauses: string[] = [];
    const params: string[] = [];
    if (actor.role === 'caretaker') {
      clauses.push('p.caretaker_id = ?');
      params.push(actor.caretakerId || '__none__');
    }
    if (filters?.patientId) {
      clauses.push('m.patient_id = ?');
      params.push(filters.patientId);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT m.*, p.name AS patient_name, p.room_number, p.bed_number, d.name AS doctor_name
         FROM medicines m
         JOIN patients p ON p.id = m.patient_id
         LEFT JOIN doctors d ON d.id = m.doctor_id
         ${whereSql}
         ORDER BY m.active DESC, p.name ASC, m.name ASC`
      )
      .all(...params) as SqlRow[];

    const allergiesAll = this.db.prepare(`SELECT * FROM patient_allergies`).all() as SqlRow[];
    return rows.map((row) => {
      const med = mapMedicine(row);
      const patientAllergies = allergiesAll.filter((a) => String(a.patient_id) === med.patientId).map(mapAllergy);
      return { ...med, allergyWarnings: checkAllergyMatches(med.name, patientAllergies) };
    });
  }

  createMedicine(
    actor: AuthUser,
    data: {
      patientId: string;
      name: string;
      dosage: string;
      timing: string[];
      foodTiming: FoodTiming;
      startDate: string;
      endDate: string | null;
      expiryDate: string | null;
      doctorId: string | null;
      stockQuantity: number;
      lowStockThreshold: number;
      instructions: string;
      active: boolean;
      acknowledgeAllergy?: boolean;
    }
  ): Medicine {
    const patient = this.ensurePatientAccess(actor, data.patientId);
    const allergies = (
      this.db.prepare(`SELECT * FROM patient_allergies WHERE patient_id = ?`).all(data.patientId) as SqlRow[]
    ).map(mapAllergy);
    const warnings = checkAllergyMatches(data.name, allergies);
    if (warnings.length > 0 && !data.acknowledgeAllergy) {
      throw new ConflictError(
        `Allergy alert: ${warnings[0].reason} Confirm review before saving this prescription.`
      );
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO medicines (
          id, patient_id, name, dosage, timing_json, food_timing, start_date, end_date,
          expiry_date, doctor_id, stock_quantity, low_stock_threshold, instructions, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        data.patientId,
        data.name.trim(),
        data.dosage.trim(),
        JSON.stringify(data.timing),
        data.foodTiming,
        data.startDate,
        data.endDate || null,
        data.expiryDate || null,
        data.doctorId || null,
        Math.max(0, Math.round(data.stockQuantity)),
        Math.max(1, Math.round(data.lowStockThreshold || 10)),
        data.instructions.trim(),
        data.active ? 1 : 0,
        now,
        now
      );

    this.logAudit(
      actor,
      'CREATE_MEDICINE',
      'medicine',
      id,
      `Added medicine "${data.name.trim()} ${data.dosage.trim()}" for ${patient.name}`,
      warnings.length > 0 ? { allergyWarningsAcknowledged: warnings.map((w) => w.allergen) } : undefined
    );

    const created = this.listMedicines(actor, { patientId: data.patientId }).find((m) => m.id === id);
    return created!;
  }

  updateMedicine(
    actor: AuthUser,
    id: string,
    data: {
      name: string;
      dosage: string;
      timing: string[];
      foodTiming: FoodTiming;
      startDate: string;
      endDate: string | null;
      expiryDate: string | null;
      doctorId: string | null;
      stockQuantity: number;
      lowStockThreshold: number;
      instructions: string;
      active: boolean;
      acknowledgeAllergy?: boolean;
    }
  ): Medicine {
    const existingRow = this.db.prepare(`SELECT * FROM medicines WHERE id = ?`).get(id) as SqlRow | undefined;
    if (!existingRow) throw new NotFoundError('Medicine record not found.');
    const patient = this.ensurePatientAccess(actor, String(existingRow.patient_id));

    const allergies = (
      this.db.prepare(`SELECT * FROM patient_allergies WHERE patient_id = ?`).all(patient.id) as SqlRow[]
    ).map(mapAllergy);
    const warnings = checkAllergyMatches(data.name, allergies);
    if (warnings.length > 0 && !data.acknowledgeAllergy) {
      throw new ConflictError(`Allergy alert: ${warnings[0].reason} Confirm review before saving.`);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE medicines SET
          name = ?, dosage = ?, timing_json = ?, food_timing = ?, start_date = ?, end_date = ?,
          expiry_date = ?, doctor_id = ?, stock_quantity = ?, low_stock_threshold = ?,
          instructions = ?, active = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        data.name.trim(),
        data.dosage.trim(),
        JSON.stringify(data.timing),
        data.foodTiming,
        data.startDate,
        data.endDate || null,
        data.expiryDate || null,
        data.doctorId || null,
        Math.max(0, Math.round(data.stockQuantity)),
        Math.max(1, Math.round(data.lowStockThreshold || 10)),
        data.instructions.trim(),
        data.active ? 1 : 0,
        now,
        id
      );

    this.logAudit(
      actor,
      'UPDATE_MEDICINE',
      'medicine',
      id,
      `Updated medicine "${data.name.trim()} ${data.dosage.trim()}" for ${patient.name} (Stock: ${Math.max(0, Math.round(data.stockQuantity))})`
    );
    return this.listMedicines(actor, { patientId: patient.id }).find((m) => m.id === id)!;
  }

  deleteMedicine(actor: AuthUser, id: string): void {
    const existingRow = this.db.prepare(`SELECT * FROM medicines WHERE id = ?`).get(id) as SqlRow | undefined;
    if (!existingRow) throw new NotFoundError('Medicine record not found.');
    const patient = this.ensurePatientAccess(actor, String(existingRow.patient_id));
    this.db.prepare(`DELETE FROM medicines WHERE id = ?`).run(id);
    this.logAudit(actor, 'DELETE_MEDICINE', 'medicine', id, `Removed medicine "${String(existingRow.name)}" for ${patient.name}`);
  }

  // ---------- Daily Schedule & Dose Recording ----------
  getDailySchedule(actor: AuthUser, dateIso: string, filters?: { patientId?: string }): ScheduledDoseItem[] {
    const clauses = [
      `p.status = 'Active'`,
      `m.active = 1`,
      `m.start_date <= ?`,
      `(m.end_date IS NULL OR m.end_date = '' OR m.end_date >= ?)`,
    ];
    const params: string[] = [dateIso, dateIso];
    if (actor.role === 'caretaker') {
      clauses.push('p.caretaker_id = ?');
      params.push(actor.caretakerId || '__none__');
    }
    if (filters?.patientId) {
      clauses.push('p.id = ?');
      params.push(filters.patientId);
    }

    const rows = this.db
      .prepare(
        `SELECT m.*, p.name AS patient_name, p.photo_url AS patient_photo_url, p.room_number, p.bed_number,
                p.caretaker_id, c.name AS caretaker_name
         FROM medicines m
         JOIN patients p ON p.id = m.patient_id
         LEFT JOIN caretakers c ON c.id = p.caretaker_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY p.room_number ASC, p.name ASC, m.name ASC`
      )
      .all(...params) as SqlRow[];

    const logsRows = this.db
      .prepare(`SELECT * FROM dose_logs WHERE scheduled_date = ?`)
      .all(dateIso) as SqlRow[];
    const logsMap = new Map<string, DoseLog>();
    for (const lr of logsRows) {
      const log = mapDoseLog(lr);
      logsMap.set(`${log.medicineId}__${log.scheduledDate}__${log.scheduledTime}`, log);
    }

    const allergiesAll = (this.db.prepare(`SELECT * FROM patient_allergies ORDER BY severity DESC`).all() as SqlRow[]).map(mapAllergy);
    const diseasesAll = (this.db.prepare(`SELECT id, patient_id, name, severity FROM patient_diseases ORDER BY severity DESC`).all() as SqlRow[]).map((d) => ({
      id: String(d.id),
      patientId: String(d.patient_id),
      name: String(d.name),
      severity: String(d.severity) as SeverityLevel,
    }));

    const items: ScheduledDoseItem[] = [];
    for (const row of rows) {
      const med = mapMedicine(row);
      const patientAllergies = allergiesAll.filter((a) => a.patientId === med.patientId);
      const patientDiseases = diseasesAll
        .filter((d) => d.patientId === med.patientId)
        .map(({ id, name, severity }) => ({ id, name, severity }));
      const warnings = checkAllergyMatches(med.name, patientAllergies);

      for (const slotTime of med.timing) {
        const key = `${med.id}__${dateIso}__${slotTime}`;
        const existingLog = logsMap.get(key) || null;
        items.push({
          key,
          patientId: med.patientId,
          patientName: String(row.patient_name),
          patientPhotoUrl: row.patient_photo_url ? String(row.patient_photo_url) : null,
          roomNumber: String(row.room_number),
          bedNumber: String(row.bed_number),
          caretakerId: row.caretaker_id ? String(row.caretaker_id) : null,
          caretakerName: row.caretaker_name ? String(row.caretaker_name) : null,
          medicineId: med.id,
          medicineName: med.name,
          dosage: med.dosage,
          foodTiming: med.foodTiming,
          instructions: med.instructions,
          stockQuantity: med.stockQuantity,
          lowStockThreshold: med.lowStockThreshold,
          expiryDate: med.expiryDate,
          scheduledDate: dateIso,
          scheduledTime: slotTime,
          status: existingLog ? existingLog.status : 'Pending',
          doseLog: existingLog,
          allergies: patientAllergies,
          diseases: patientDiseases,
          allergyWarnings: warnings,
        });
      }
    }

    items.sort((a, b) => {
      if (a.scheduledTime !== b.scheduledTime) return a.scheduledTime.localeCompare(b.scheduledTime);
      if (a.roomNumber !== b.roomNumber) return a.roomNumber.localeCompare(b.roomNumber);
      return a.patientName.localeCompare(b.patientName);
    });
    return items;
  }

  recordDose(
    actor: AuthUser,
    input: {
      medicineId: string;
      scheduledDate: string;
      scheduledTime: string;
      status: DoseStatus;
      reason?: string;
      allergyOverrideNote?: string;
    }
  ): DoseLog {
    const medRow = this.db.prepare(`SELECT * FROM medicines WHERE id = ?`).get(input.medicineId) as SqlRow | undefined;
    if (!medRow) throw new NotFoundError('Medicine record not found.');
    const med = mapMedicine(medRow);
    const patient = this.ensurePatientAccess(actor, med.patientId);

    if (!med.timing.includes(input.scheduledTime)) {
      throw new ValidationError('Invalid scheduled time slot for this medicine.');
    }
    if ((input.status === 'Missed' || input.status === 'Refused') && (!input.reason || input.reason.trim().length < 3)) {
      throw new ValidationError(`Please provide a short reason when marking a dose as ${input.status}.`);
    }

    const allergies = (
      this.db.prepare(`SELECT * FROM patient_allergies WHERE patient_id = ?`).all(patient.id) as SqlRow[]
    ).map(mapAllergy);
    const warnings = checkAllergyMatches(med.name, allergies);
    if (input.status === 'Given' && warnings.length > 0 && (!input.allergyOverrideNote || input.allergyOverrideNote.trim().length < 5)) {
      throw new ConflictError(
        `Allergy warning active (${warnings.map((w) => w.allergen).join(', ')}). Enter a confirmation note if authorized to proceed.`
      );
    }

    const existing = this.db
      .prepare(`SELECT id, recorded_by_name, status FROM dose_logs WHERE medicine_id = ? AND scheduled_date = ? AND scheduled_time = ?`)
      .get(med.id, input.scheduledDate, input.scheduledTime) as SqlRow | undefined;
    if (existing) {
      throw new ConflictError(
        `This dose was already marked as ${String(existing.status)} by ${String(existing.recorded_by_name)}. Duplicate entries are blocked for safety.`
      );
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO dose_logs (
            id, patient_id, medicine_id, scheduled_date, scheduled_time,
            status, recorded_at, recorded_by_user_id, recorded_by_name, reason, allergy_override_note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          patient.id,
          med.id,
          input.scheduledDate,
          input.scheduledTime,
          input.status,
          now,
          actor.id,
          actor.name,
          (input.reason || '').trim(),
          (input.allergyOverrideNote || '').trim()
        );

      if (input.status === 'Given') {
        this.db
          .prepare(`UPDATE medicines SET stock_quantity = MAX(0, stock_quantity - 1), updated_at = ? WHERE id = ?`)
          .run(now, med.id);
      }

      this.logAudit(
        actor,
        `DOSE_${input.status.toUpperCase()}`,
        'dose',
        id,
        `Marked ${med.name} ${med.dosage} for ${patient.name} (${input.scheduledDate} ${input.scheduledTime}) as ${input.status}`,
        {
          reason: (input.reason || '').trim() || undefined,
          allergyOverrideNote: (input.allergyOverrideNote || '').trim() || undefined,
        }
      );

      this.db.exec('COMMIT');
    } catch (err: unknown) {
      this.db.exec('ROLLBACK');
      const message = err instanceof Error ? err.message : '';
      if (message.includes('UNIQUE constraint')) {
        throw new ConflictError('This dose has already been recorded. Duplicate entries are blocked for safety.');
      }
      throw err;
    }

    return {
      id,
      patientId: patient.id,
      medicineId: med.id,
      scheduledDate: input.scheduledDate,
      scheduledTime: input.scheduledTime,
      status: input.status,
      recordedAt: now,
      recordedByUserId: actor.id,
      recordedByName: actor.name,
      reason: (input.reason || '').trim(),
      allergyOverrideNote: (input.allergyOverrideNote || '').trim(),
    };
  }

  // ---------- Dashboard ----------
  getDashboardSummary(actor: AuthUser, dateIso: string = getTodayIso()): DashboardSummary {
    const patients = this.listPatients(actor).filter((p) => p.status === 'Active');
    const medicines = this.listMedicines(actor).filter((m) => m.active);
    const schedule = this.getDailySchedule(actor, dateIso);

    const activeCaretakersRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM caretakers WHERE active = 1`)
      .get() as { cnt: number };

    const givenCount = schedule.filter((s) => s.status === 'Given').length;
    const pendingCount = schedule.filter((s) => s.status === 'Pending').length;
    const missedCount = schedule.filter((s) => s.status === 'Missed').length;
    const refusedCount = schedule.filter((s) => s.status === 'Refused').length;

    const lowStockMedicines = medicines.filter((m) => m.stockQuantity <= m.lowStockThreshold);
    const warnDate = getDateOffsetIso(config.expiryWarningDays);
    const expiringMedicines = medicines
      .filter((m) => m.expiryDate && m.expiryDate <= warnDate)
      .sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''));

    const allergyAlertCount = medicines.filter((m) => (m.allergyWarnings?.length || 0) > 0).length;

    // 7-day trend
    const sevenDayTrend = [];
    for (let i = -6; i <= 0; i++) {
      const dayIso = getDateOffsetIso(i);
      const daySchedule = this.getDailySchedule(actor, dayIso);
      const dt = new Date(`${dayIso}T12:00:00`);
      const label = dt.toLocaleDateString('en-US', { weekday: 'short', month: 'numeric', day: 'numeric' });
      sevenDayTrend.push({
        date: dayIso,
        label,
        given: daySchedule.filter((s) => s.status === 'Given').length,
        missed: daySchedule.filter((s) => s.status === 'Missed').length,
        refused: daySchedule.filter((s) => s.status === 'Refused').length,
        pending: daySchedule.filter((s) => s.status === 'Pending').length,
      });
    }

    const healthyStock = medicines.filter((m) => m.stockQuantity > m.lowStockThreshold && (!m.expiryDate || m.expiryDate > warnDate)).length;

    const urgentDoses = schedule
      .filter((s) => s.status === 'Pending' || s.status === 'Missed' || s.allergyWarnings.length > 0)
      .slice(0, 6);

    const recentAudit = actor.role === 'admin' ? this.listAuditLogs({ limit: 6 }) : [];

    return {
      date: dateIso,
      stats: {
        totalPatients: patients.length,
        activeCaretakers: Number(activeCaretakersRow.cnt),
        todayTotalDoses: schedule.length,
        givenCount,
        pendingCount,
        missedCount,
        refusedCount,
        lowStockCount: lowStockMedicines.length,
        expiringSoonCount: expiringMedicines.length,
        allergyAlertCount,
      },
      lowStockMedicines: lowStockMedicines.slice(0, 8),
      expiringMedicines: expiringMedicines.slice(0, 8),
      urgentDoses,
      sevenDayTrend,
      statusBreakdown: {
        given: givenCount,
        pending: pendingCount,
        missed: missedCount,
        refused: refusedCount,
      },
      stockByCategory: [
        { label: 'Healthy Stock', count: healthyStock },
        { label: 'Low Stock', count: lowStockMedicines.length },
        { label: 'Expiring ≤30d', count: expiringMedicines.length },
      ],
      recentAudit,
    };
  }

  // ---------- Reports ----------
  getMonthlyReportData(actor: AuthUser, yearMonth: string, patientId?: string): {
    yearMonth: string;
    totalRecorded: number;
    given: number;
    missed: number;
    refused: number;
    logs: Array<{
      scheduledDate: string;
      scheduledTime: string;
      patientName: string;
      roomNumber: string;
      medicineName: string;
      dosage: string;
      status: DoseStatus;
      recordedByName: string;
      reason: string;
    }>;
  } {
    const start = `${yearMonth}-01`;
    const end = `${yearMonth}-31`;
    const clauses = ['dl.scheduled_date >= ?', 'dl.scheduled_date <= ?'];
    const params: string[] = [start, end];

    if (actor.role === 'caretaker') {
      clauses.push('p.caretaker_id = ?');
      params.push(actor.caretakerId || '__none__');
    }
    if (patientId) {
      this.ensurePatientAccess(actor, patientId);
      clauses.push('dl.patient_id = ?');
      params.push(patientId);
    }

    const rows = this.db
      .prepare(
        `SELECT dl.*, p.name AS patient_name, p.room_number, m.name AS medicine_name, m.dosage
         FROM dose_logs dl
         JOIN patients p ON p.id = dl.patient_id
         JOIN medicines m ON m.id = dl.medicine_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY dl.scheduled_date ASC, dl.scheduled_time ASC, p.name ASC`
      )
      .all(...params) as SqlRow[];

    const logs = rows.map((r) => ({
      scheduledDate: String(r.scheduled_date),
      scheduledTime: String(r.scheduled_time),
      patientName: String(r.patient_name),
      roomNumber: String(r.room_number),
      medicineName: String(r.medicine_name),
      dosage: String(r.dosage),
      status: String(r.status) as DoseStatus,
      recordedByName: String(r.recorded_by_name),
      reason: String(r.reason || ''),
    }));

    return {
      yearMonth,
      totalRecorded: logs.length,
      given: logs.filter((l) => l.status === 'Given').length,
      missed: logs.filter((l) => l.status === 'Missed').length,
      refused: logs.filter((l) => l.status === 'Refused').length,
      logs,
    };
  }
}

export const repository = new SqliteRepository();
