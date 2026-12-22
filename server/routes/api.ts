import express from 'express';
import multer from 'multer';
import { config, getTodayIso } from '../config.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  repository,
} from '../db/repository.ts';
import { seedSampleData } from '../db/seed.ts';
import type { DoseStatus, FoodTiming, SeverityLevel, ShiftType } from '../db/types.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { requireSessionOrFirebaseAuth } from '../middleware/firebaseVerify.ts';
import { checkAllergyMatches } from '../services/allergyCheck.ts';
import { streamMonthlyReportPdf, streamPatientHistoryPdf } from '../services/pdfReports.ts';
import { storageAdapter } from '../services/storage.ts';

export const apiRouter = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const PHOTO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const REPORT_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

const uploadPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes },
  fileFilter: (_req, file, cb) => {
    if (!PHOTO_MIMES.has(file.mimetype)) {
      cb(new ValidationError('Only JPG, PNG, or WebP images are allowed for photos.'));
      return;
    }
    cb(null, true);
  },
});

const uploadReport = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes },
  fileFilter: (_req, file, cb) => {
    if (!REPORT_MIMES.has(file.mimetype)) {
      cb(new ValidationError('Only PDF, JPG, PNG, or WebP files are allowed for medical reports.'));
      return;
    }
    cb(null, true);
  },
});

function handleError(res: express.Response, err: unknown): void {
  if (
    err instanceof ValidationError ||
    err instanceof ConflictError ||
    err instanceof NotFoundError ||
    err instanceof ForbiddenError
  ) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  if (err && typeof err === 'object' && 'code' in err && err.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ error: 'File is too large. Maximum allowed size is 5 MB.' });
    return;
  }
  console.error('[MedMinder API Error]', err instanceof Error ? err.message : 'Unknown error');
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asDate(value: unknown, fallback?: string): string {
  const s = asString(value);
  if (!s && fallback !== undefined) return fallback;
  if (!DATE_RE.test(s)) throw new ValidationError('Please enter a valid date (YYYY-MM-DD).');
  return s;
}

function asShift(value: unknown): ShiftType {
  const s = asString(value);
  if (s === 'Morning' || s === 'Evening' || s === 'Night' || s === 'Rotating') return s;
  throw new ValidationError('Please choose a valid shift (Morning, Evening, Night, or Rotating).');
}

function asSeverity(value: unknown): SeverityLevel {
  const s = asString(value);
  if (s === 'Mild' || s === 'Moderate' || s === 'Severe') return s;
  throw new ValidationError('Please choose a valid severity (Mild, Moderate, or Severe).');
}

function asFoodTiming(value: unknown): FoodTiming {
  const s = asString(value);
  if (s === 'Before Food' || s === 'After Food' || s === 'With Food' || s === 'Anytime') return s;
  throw new ValidationError('Please select a valid food timing instruction.');
}

function asDoseStatus(value: unknown): DoseStatus {
  const s = asString(value);
  if (s === 'Given' || s === 'Missed' || s === 'Refused') return s;
  throw new ValidationError('Status must be Given, Missed, or Refused.');
}

// ---------- Health Check (for Render) ----------
apiRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'MedMinder',
    today: getTodayIso(),
  });
});

// ---------- Auth & First-Run Setup ----------
apiRouter.get('/auth/status', (_req, res) => {
  try {
    res.json({
      setupRequired: !repository.hasAdminAccount(),
      today: getTodayIso(),
    });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/auth/setup', (req, res) => {
  try {
    if (repository.hasAdminAccount()) {
      throw new ForbiddenError('Initial admin setup has already been completed. Please sign in.');
    }
    const name = asString(req.body?.name);
    const email = asString(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const loadSampleData = req.body?.loadSampleData !== false;
    const sampleCaretakerPassword =
      typeof req.body?.sampleCaretakerPassword === 'string' ? req.body.sampleCaretakerPassword : '';

    if (name.length < 2) throw new ValidationError('Please enter an admin name.');
    if (!EMAIL_RE.test(email)) throw new ValidationError('Please enter a valid email address.');
    if (password.length < 8) throw new ValidationError('Admin password must be at least 8 characters long.');
    if (loadSampleData && sampleCaretakerPassword && sampleCaretakerPassword.length < 8) {
      throw new ValidationError('Optional caretaker sample password must be at least 8 characters.');
    }

    const adminUser = repository.createUser({
      email,
      password,
      role: 'admin',
      name,
      active: true,
    });
    const authUser = {
      id: adminUser.id,
      email: adminUser.email,
      role: adminUser.role,
      name: adminUser.name,
      caretakerId: null,
      active: true,
      photoUrl: null,
    };

    repository.logAudit(authUser, 'INITIAL_SETUP', 'user', adminUser.id, `Created initial admin account: ${email}`);

    if (loadSampleData) {
      seedSampleData({
        adminActor: authUser,
        sampleCaretakerPassword: sampleCaretakerPassword || undefined,
      });
    }

    const session = repository.createSession(adminUser.id);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: authUser,
    });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/auth/login', (req, res) => {
  try {
    const email = asString(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!EMAIL_RE.test(email) || !password) {
      throw new ValidationError('Please enter your email and password.');
    }
    const user = repository.verifyLogin(email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password, or account is inactive.' });
      return;
    }
    const session = repository.createSession(user.id);
    repository.logAudit(user, 'LOGIN', 'session', user.id, `${user.name} signed in.`);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user,
    });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/auth/logout', requireAuth, (req, res) => {
  try {
    if (req.sessionToken) {
      repository.deleteSession(req.sessionToken);
    }
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// ---------- Authenticated File Delivery ----------
apiRouter.get('/files/photos/:key', requireAuth, (req, res) => {
  try {
    const key = asString(req.params.key);
    const resolved = storageAdapter.resolveReadPath('photos', key);
    if (!resolved) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(resolved);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/diseases/:id/report', requireAuth, (req, res) => {
  try {
    const disease = repository.getDiseaseById(asString(req.params.id));
    if (!disease || !disease.reportFileKey) {
      throw new NotFoundError('No medical report uploaded for this condition.');
    }
    // Enforce caretaker access to assigned patient only
    repository.ensurePatientAccess(req.user!, disease.patientId);
    const resolved = storageAdapter.resolveReadPath('reports', disease.reportFileKey);
    if (!resolved) {
      throw new NotFoundError('Report file could not be found on disk.');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', disease.reportMimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${(disease.reportFileName || 'medical_report').replace(/"/g, '')}"`
    );
    res.sendFile(resolved);
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Dashboard ----------
apiRouter.get('/dashboard', requireAuth, (req, res) => {
  try {
    const dateIso = req.query.date ? asDate(req.query.date) : getTodayIso();
    res.json(repository.getDashboardSummary(req.user!, dateIso));
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Doctors (Records Only — Admin Manages) ----------
apiRouter.get('/doctors', requireAuth, (_req, res) => {
  try {
    res.json({ doctors: repository.listDoctors() });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/doctors', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    if (name.length < 2) throw new ValidationError('Doctor name is required.');
    const doctor = repository.createDoctor(req.user!, {
      name,
      specialty: asString(req.body?.specialty),
      phone: asString(req.body?.phone),
      email: asString(req.body?.email),
      clinic: asString(req.body?.clinic),
      notes: asString(req.body?.notes),
    });
    res.status(201).json({ doctor });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/doctors/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    if (name.length < 2) throw new ValidationError('Doctor name is required.');
    const doctor = repository.updateDoctor(req.user!, asString(req.params.id), {
      name,
      specialty: asString(req.body?.specialty),
      phone: asString(req.body?.phone),
      email: asString(req.body?.email),
      clinic: asString(req.body?.clinic),
      notes: asString(req.body?.notes),
    });
    res.json({ doctor });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.delete('/doctors/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    repository.deleteDoctor(req.user!, asString(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Caretakers (Admin Only) ----------
apiRouter.get('/caretakers', requireAuth, requireRole('admin'), (_req, res) => {
  try {
    res.json({ caretakers: repository.listCaretakers() });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/caretakers', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    const email = asString(req.body?.email).toLowerCase();
    const phone = asString(req.body?.phone);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (name.length < 2) throw new ValidationError('Caretaker name is required.');
    if (!EMAIL_RE.test(email)) throw new ValidationError('Valid email address is required.');
    if (phone.length < 5) throw new ValidationError('Phone number is required.');
    if (password && password.length < 8) {
      throw new ValidationError('Login password must be at least 8 characters.');
    }

    const caretaker = repository.createCaretaker(req.user!, {
      name,
      email,
      phone,
      address: asString(req.body?.address),
      shift: asShift(req.body?.shift || 'Morning'),
      joiningDate: asDate(req.body?.joiningDate, getTodayIso()),
      active: req.body?.active !== false,
      password: password || undefined,
    });
    res.status(201).json({ caretaker });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/caretakers/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    const email = asString(req.body?.email).toLowerCase();
    const phone = asString(req.body?.phone);
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (name.length < 2) throw new ValidationError('Caretaker name is required.');
    if (!EMAIL_RE.test(email)) throw new ValidationError('Valid email address is required.');
    if (phone.length < 5) throw new ValidationError('Phone number is required.');
    if (newPassword && newPassword.length < 8) {
      throw new ValidationError('New password must be at least 8 characters.');
    }

    const caretaker = repository.updateCaretaker(req.user!, asString(req.params.id), {
      name,
      email,
      phone,
      address: asString(req.body?.address),
      shift: asShift(req.body?.shift || 'Morning'),
      joiningDate: asDate(req.body?.joiningDate, getTodayIso()),
      active: Boolean(req.body?.active),
      newPassword: newPassword || undefined,
    });
    res.json({ caretaker });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post(
  '/caretakers/:id/photo',
  requireAuth,
  requireRole('admin'),
  uploadPhoto.single('photo'),
  async (req, res) => {
    try {
      if (!req.file) throw new ValidationError('Please choose an image file to upload.');
      const stored = await storageAdapter.saveFile('photos', req.file.buffer, req.file.originalname, req.file.mimetype);
      const caretaker = repository.updateCaretakerPhoto(req.user!, asString(req.params.id), `/api/files/photos/${stored.storageKey}`);
      res.json({ caretaker });
    } catch (err) {
      handleError(res, err);
    }
  }
);

// ---------- Patients ----------
apiRouter.get('/patients', requireAuth, (req, res) => {
  try {
    res.json({ patients: repository.listPatients(req.user!) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/patients/:id', requireAuth, (req, res) => {
  try {
    res.json(repository.getPatientFullProfile(req.user!, asString(req.params.id)));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/patients', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    const age = Number(req.body?.age);
    const gender = asString(req.body?.gender);
    const roomNumber = asString(req.body?.roomNumber);
    const bedNumber = asString(req.body?.bedNumber);
    const emergencyContactName = asString(req.body?.emergencyContactName);
    const emergencyContactPhone = asString(req.body?.emergencyContactPhone);

    if (name.length < 2) throw new ValidationError('Resident name is required.');
    if (!Number.isFinite(age) || age < 40 || age > 125) {
      throw new ValidationError('Please enter a valid resident age (40–125).');
    }
    if (gender !== 'Female' && gender !== 'Male' && gender !== 'Other') {
      throw new ValidationError('Please choose a valid gender.');
    }
    if (!roomNumber || !bedNumber) throw new ValidationError('Room and bed numbers are required.');
    if (!emergencyContactName || !emergencyContactPhone) {
      throw new ValidationError('Emergency contact name and phone are required.');
    }

    const patient = repository.createPatient(req.user!, {
      name,
      age,
      gender,
      bloodGroup: asString(req.body?.bloodGroup),
      roomNumber,
      bedNumber,
      admissionDate: asDate(req.body?.admissionDate, getTodayIso()),
      emergencyContactName,
      emergencyContactPhone,
      familyContactName: asString(req.body?.familyContactName),
      familyContactPhone: asString(req.body?.familyContactPhone),
      doctorId: asString(req.body?.doctorId) || null,
      caretakerId: asString(req.body?.caretakerId) || null,
      status: req.body?.status === 'Discharged' ? 'Discharged' : 'Active',
      notes: asString(req.body?.notes),
    });
    res.status(201).json({ patient });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/patients/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    const age = Number(req.body?.age);
    const gender = asString(req.body?.gender);
    const roomNumber = asString(req.body?.roomNumber);
    const bedNumber = asString(req.body?.bedNumber);
    const emergencyContactName = asString(req.body?.emergencyContactName);
    const emergencyContactPhone = asString(req.body?.emergencyContactPhone);

    if (name.length < 2) throw new ValidationError('Resident name is required.');
    if (!Number.isFinite(age) || age < 40 || age > 125) {
      throw new ValidationError('Please enter a valid resident age (40–125).');
    }
    if (gender !== 'Female' && gender !== 'Male' && gender !== 'Other') {
      throw new ValidationError('Please choose a valid gender.');
    }
    if (!roomNumber || !bedNumber) throw new ValidationError('Room and bed numbers are required.');
    if (!emergencyContactName || !emergencyContactPhone) {
      throw new ValidationError('Emergency contact name and phone are required.');
    }

    const patient = repository.updatePatient(req.user!, asString(req.params.id), {
      name,
      age,
      gender,
      bloodGroup: asString(req.body?.bloodGroup),
      roomNumber,
      bedNumber,
      admissionDate: asDate(req.body?.admissionDate, getTodayIso()),
      emergencyContactName,
      emergencyContactPhone,
      familyContactName: asString(req.body?.familyContactName),
      familyContactPhone: asString(req.body?.familyContactPhone),
      doctorId: asString(req.body?.doctorId) || null,
      caretakerId: asString(req.body?.caretakerId) || null,
      status: req.body?.status === 'Discharged' ? 'Discharged' : 'Active',
      notes: asString(req.body?.notes),
    });
    res.json({ patient });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post(
  '/patients/:id/photo',
  requireAuth,
  requireRole('admin'),
  uploadPhoto.single('photo'),
  async (req, res) => {
    try {
      if (!req.file) throw new ValidationError('Please choose an image file to upload.');
      const stored = await storageAdapter.saveFile('photos', req.file.buffer, req.file.originalname, req.file.mimetype);
      const patient = repository.updatePatientPhoto(req.user!, asString(req.params.id), `/api/files/photos/${stored.storageKey}`);
      res.json({ patient });
    } catch (err) {
      handleError(res, err);
    }
  }
);

// ---------- Diseases & Allergies ----------
apiRouter.post('/patients/:id/diseases', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    if (name.length < 2) throw new ValidationError('Condition name is required.');
    const diagnosedDate = asString(req.body?.diagnosedDate);
    if (diagnosedDate && !DATE_RE.test(diagnosedDate)) {
      throw new ValidationError('Diagnosed date must use YYYY-MM-DD format.');
    }
    const disease = repository.addDisease(req.user!, asString(req.params.id), {
      name,
      diagnosedDate,
      severity: asSeverity(req.body?.severity || 'Moderate'),
      notes: asString(req.body?.notes),
    });
    res.status(201).json({ disease });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post(
  '/diseases/:id/report',
  requireAuth,
  requireRole('admin'),
  uploadReport.single('report'),
  async (req, res) => {
    try {
      if (!req.file) throw new ValidationError('Please choose a PDF or image medical report.');
      const stored = await storageAdapter.saveFile('reports', req.file.buffer, req.file.originalname, req.file.mimetype);
      const disease = repository.attachDiseaseReport(
        req.user!,
        asString(req.params.id),
        stored.storageKey,
        stored.originalName,
        stored.mimeType
      );
      res.json({ disease });
    } catch (err) {
      handleError(res, err);
    }
  }
);

apiRouter.delete('/diseases/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const removed = repository.deleteDisease(req.user!, asString(req.params.id));
    if (removed.reportFileKey) {
      await storageAdapter.deleteFile('reports', removed.reportFileKey);
    }
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/patients/:id/allergies', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const allergen = asString(req.body?.allergen);
    if (allergen.length < 2) throw new ValidationError('Allergen name is required.');
    const allergy = repository.addAllergy(req.user!, asString(req.params.id), {
      allergen,
      reaction: asString(req.body?.reaction),
      severity: asSeverity(req.body?.severity || 'Moderate'),
      notes: asString(req.body?.notes),
    });
    res.status(201).json({ allergy });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.delete('/allergies/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    repository.deleteAllergy(req.user!, asString(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Medicines & Live Allergy Check ----------
apiRouter.post('/medicines/allergy-check', requireAuth, (req, res) => {
  try {
    const patientId = asString(req.body?.patientId);
    const medicineName = asString(req.body?.medicineName);
    if (!patientId || !medicineName) {
      res.json({ warnings: [] });
      return;
    }
    const profile = repository.getPatientFullProfile(req.user!, patientId);
    const warnings = checkAllergyMatches(medicineName, profile.allergies);
    res.json({ warnings });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/medicines', requireAuth, (req, res) => {
  try {
    const patientId = asString(req.query.patientId);
    res.json({ medicines: repository.listMedicines(req.user!, patientId ? { patientId } : undefined) });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/medicines', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const patientId = asString(req.body?.patientId);
    const name = asString(req.body?.name);
    const dosage = asString(req.body?.dosage);
    const timingRaw = Array.isArray(req.body?.timing) ? req.body.timing : [];
    const timing = Array.from(
      new Set(timingRaw.map((v: unknown) => asString(v)).filter((v: string) => TIME_RE.test(v)))
    ).sort() as string[];
    const stockQuantity = Number(req.body?.stockQuantity);
    const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 10);

    if (!patientId) throw new ValidationError('Please select a resident.');
    if (name.length < 2) throw new ValidationError('Medicine name is required.');
    if (dosage.length < 1) throw new ValidationError('Dosage is required (e.g. 500 mg tablet).');
    if (timing.length === 0) throw new ValidationError('Please add at least one valid daily time (HH:MM).');
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      throw new ValidationError('Stock quantity must be 0 or greater.');
    }

    const endDate = asString(req.body?.endDate);
    if (endDate && !DATE_RE.test(endDate)) throw new ValidationError('End date must use YYYY-MM-DD format.');
    const expiryDate = asString(req.body?.expiryDate);
    if (expiryDate && !DATE_RE.test(expiryDate)) throw new ValidationError('Expiry date must use YYYY-MM-DD format.');

    const medicine = repository.createMedicine(req.user!, {
      patientId,
      name,
      dosage,
      timing,
      foodTiming: asFoodTiming(req.body?.foodTiming || 'After Food'),
      startDate: asDate(req.body?.startDate, getTodayIso()),
      endDate: endDate || null,
      expiryDate: expiryDate || null,
      doctorId: asString(req.body?.doctorId) || null,
      stockQuantity,
      lowStockThreshold: Number.isFinite(lowStockThreshold) ? lowStockThreshold : 10,
      instructions: asString(req.body?.instructions),
      active: req.body?.active !== false,
      acknowledgeAllergy: Boolean(req.body?.acknowledgeAllergy),
    });
    res.status(201).json({ medicine });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.put('/medicines/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const name = asString(req.body?.name);
    const dosage = asString(req.body?.dosage);
    const timingRaw = Array.isArray(req.body?.timing) ? req.body.timing : [];
    const timing = Array.from(
      new Set(timingRaw.map((v: unknown) => asString(v)).filter((v: string) => TIME_RE.test(v)))
    ).sort() as string[];
    const stockQuantity = Number(req.body?.stockQuantity);
    const lowStockThreshold = Number(req.body?.lowStockThreshold ?? 10);

    if (name.length < 2) throw new ValidationError('Medicine name is required.');
    if (dosage.length < 1) throw new ValidationError('Dosage is required.');
    if (timing.length === 0) throw new ValidationError('Please add at least one valid daily time (HH:MM).');
    if (!Number.isFinite(stockQuantity) || stockQuantity < 0) {
      throw new ValidationError('Stock quantity must be 0 or greater.');
    }

    const endDate = asString(req.body?.endDate);
    if (endDate && !DATE_RE.test(endDate)) throw new ValidationError('End date must use YYYY-MM-DD format.');
    const expiryDate = asString(req.body?.expiryDate);
    if (expiryDate && !DATE_RE.test(expiryDate)) throw new ValidationError('Expiry date must use YYYY-MM-DD format.');

    const medicine = repository.updateMedicine(req.user!, asString(req.params.id), {
      name,
      dosage,
      timing,
      foodTiming: asFoodTiming(req.body?.foodTiming || 'After Food'),
      startDate: asDate(req.body?.startDate, getTodayIso()),
      endDate: endDate || null,
      expiryDate: expiryDate || null,
      doctorId: asString(req.body?.doctorId) || null,
      stockQuantity,
      lowStockThreshold: Number.isFinite(lowStockThreshold) ? lowStockThreshold : 10,
      instructions: asString(req.body?.instructions),
      active: req.body?.active !== false,
      acknowledgeAllergy: Boolean(req.body?.acknowledgeAllergy),
    });
    res.json({ medicine });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.delete('/medicines/:id', requireAuth, requireRole('admin'), (req, res) => {
  try {
    repository.deleteMedicine(req.user!, asString(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Daily Schedule & Dose Recording ----------
apiRouter.get('/schedule', requireAuth, (req, res) => {
  try {
    const dateIso = req.query.date ? asDate(req.query.date) : getTodayIso();
    const patientId = asString(req.query.patientId);
    const items = repository.getDailySchedule(req.user!, dateIso, patientId ? { patientId } : undefined);
    res.json({ date: dateIso, items });
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/doses', requireAuth, (req, res) => {
  try {
    const medicineId = asString(req.body?.medicineId);
    const scheduledDate = asDate(req.body?.scheduledDate, getTodayIso());
    const scheduledTime = asString(req.body?.scheduledTime);
    const status = asDoseStatus(req.body?.status);
    if (!medicineId) throw new ValidationError('Medicine ID is required.');
    if (!TIME_RE.test(scheduledTime)) throw new ValidationError('Invalid scheduled time.');

    const doseLog = repository.recordDose(req.user!, {
      medicineId,
      scheduledDate,
      scheduledTime,
      status,
      reason: asString(req.body?.reason),
      allergyOverrideNote: asString(req.body?.allergyOverrideNote),
    });
    res.status(201).json({ doseLog });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Reports (JSON preview + PDF download) ----------
apiRouter.get('/reports/monthly', requireAuth, (req, res) => {
  try {
    const now = getTodayIso().slice(0, 7);
    const yearMonth = asString(req.query.month) || now;
    if (!MONTH_RE.test(yearMonth)) {
      throw new ValidationError('Month must use YYYY-MM format.');
    }
    const patientId = asString(req.query.patientId);
    res.json(repository.getMonthlyReportData(req.user!, yearMonth, patientId || undefined));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/reports/patient/:id/pdf', requireAuth, (req, res) => {
  try {
    const profile = repository.getPatientFullProfile(req.user!, asString(req.params.id));
    repository.logAudit(
      req.user!,
      'EXPORT_PATIENT_PDF',
      'report',
      profile.patient.id,
      `Exported PDF history report for ${profile.patient.name}`
    );
    streamPatientHistoryPdf(res, profile);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get('/reports/monthly/pdf', requireAuth, (req, res) => {
  try {
    const now = getTodayIso().slice(0, 7);
    const yearMonth = asString(req.query.month) || now;
    if (!MONTH_RE.test(yearMonth)) {
      throw new ValidationError('Month must use YYYY-MM format.');
    }
    const patientId = asString(req.query.patientId);
    const report = repository.getMonthlyReportData(req.user!, yearMonth, patientId || undefined);
    const scopeLabel = patientId
      ? repository.ensurePatientAccess(req.user!, patientId).name
      : req.user!.role === 'caretaker'
        ? `Assigned residents (${req.user!.name})`
        : 'All residents';

    repository.logAudit(
      req.user!,
      'EXPORT_MONTHLY_PDF',
      'report',
      patientId || 'all',
      `Exported monthly medication PDF report for ${yearMonth} (${scopeLabel})`
    );
    streamMonthlyReportPdf(res, report, scopeLabel);
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Render PDF Reports from Firestore Data ----------
apiRouter.post('/reports/render/patient-pdf', requireSessionOrFirebaseAuth, (req, res) => {
  try {
    const profile = req.body?.profile;
    if (!profile || !profile.patient || !profile.patient.name) {
      throw new ValidationError('Invalid resident profile data for PDF export.');
    }
    streamPatientHistoryPdf(res, profile);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post('/reports/render/monthly-pdf', requireSessionOrFirebaseAuth, (req, res) => {
  try {
    const report = req.body?.report;
    const scopeLabel = asString(req.body?.scopeLabel) || 'All residents';
    if (!report || !report.yearMonth || !Array.isArray(report.logs)) {
      throw new ValidationError('Invalid monthly report data for PDF export.');
    }
    streamMonthlyReportPdf(res, report, scopeLabel);
  } catch (err) {
    handleError(res, err);
  }
});

// ---------- Audit Logs (Admin Only) ----------
apiRouter.get('/audit-logs', requireAuth, requireRole('admin'), (req, res) => {
  try {
    const entityType = asString(req.query.entityType);
    const search = asString(req.query.search);
    const limit = Number(req.query.limit) || 150;
    res.json({ logs: repository.listAuditLogs({ entityType, search, limit }) });
  } catch (err) {
    handleError(res, err);
  }
});
