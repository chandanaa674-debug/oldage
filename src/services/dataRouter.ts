import { checkAllergyMatchesClient } from './allergyCheck';
import {
  fsAddAllergy,
  fsAddDisease,
  fsCreateCaretaker,
  fsCreateDoctor,
  fsCreateMedicine,
  fsCreatePatient,
  fsDeleteAllergy,
  fsDeleteDisease,
  fsDeleteDoctor,
  fsDeleteMedicine,
  fsGetDailySchedule,
  fsGetDashboardSummary,
  fsGetMonthlyReport,
  fsGetPatientProfile,
  fsListAuditLogs,
  fsListCaretakers,
  fsListDoctors,
  fsListMedicines,
  fsListPatients,
  fsRecordDose,
  fsUpdateCaretaker,
  fsUpdateDoctor,
  fsUpdateMedicine,
  fsUpdatePatient,
} from './firestoreRepo';
import type { DoseStatus, FoodTiming, Patient, SeverityLevel, ShiftType } from '../types';

export async function routeFirestoreRequest(path: string, options: RequestInit = {}): Promise<unknown> {
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(path, 'http://local');
  const pathname = url.pathname;
  const body =
    typeof options.body === 'string' && options.body.length > 0
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  // Dashboard
  if (method === 'GET' && pathname === '/api/dashboard') {
    return fsGetDashboardSummary(url.searchParams.get('date') || undefined);
  }

  // Doctors
  if (method === 'GET' && pathname === '/api/doctors') {
    return { doctors: await fsListDoctors() };
  }
  if (method === 'POST' && pathname === '/api/doctors') {
    return {
      doctor: await fsCreateDoctor({
        name: String(body.name || ''),
        specialty: String(body.specialty || ''),
        phone: String(body.phone || ''),
        email: String(body.email || ''),
        clinic: String(body.clinic || ''),
        notes: String(body.notes || ''),
      }),
    };
  }
  const doctorMatch = pathname.match(/^\/api\/doctors\/([^/]+)$/);
  if (doctorMatch && method === 'PUT') {
    return {
      doctor: await fsUpdateDoctor(doctorMatch[1], {
        name: String(body.name || ''),
        specialty: String(body.specialty || ''),
        phone: String(body.phone || ''),
        email: String(body.email || ''),
        clinic: String(body.clinic || ''),
        notes: String(body.notes || ''),
      }),
    };
  }
  if (doctorMatch && method === 'DELETE') {
    await fsDeleteDoctor(doctorMatch[1]);
    return { ok: true };
  }

  // Caretakers
  if (method === 'GET' && pathname === '/api/caretakers') {
    return { caretakers: await fsListCaretakers() };
  }
  if (method === 'POST' && pathname === '/api/caretakers') {
    return {
      caretaker: await fsCreateCaretaker({
        name: String(body.name || ''),
        email: String(body.email || ''),
        phone: String(body.phone || ''),
        address: String(body.address || ''),
        shift: String(body.shift || 'Morning') as ShiftType,
        joiningDate: String(body.joiningDate || ''),
        active: body.active !== false,
      }),
    };
  }
  const ctMatch = pathname.match(/^\/api\/caretakers\/([^/]+)$/);
  if (ctMatch && method === 'PUT') {
    return {
      caretaker: await fsUpdateCaretaker(ctMatch[1], {
        name: String(body.name || ''),
        email: String(body.email || ''),
        phone: String(body.phone || ''),
        address: String(body.address || ''),
        shift: String(body.shift || 'Morning') as ShiftType,
        joiningDate: String(body.joiningDate || ''),
        active: Boolean(body.active),
      }),
    };
  }
  if (pathname.match(/^\/api\/caretakers\/[^/]+\/photo$/)) {
    throw new Error('Photo uploads to cloud require server mode; use an image URL or run in Server Mode.');
  }

  // Patients
  if (method === 'GET' && pathname === '/api/patients') {
    return { patients: await fsListPatients() };
  }
  if (method === 'POST' && pathname === '/api/patients') {
    return {
      patient: await fsCreatePatient({
        name: String(body.name || ''),
        age: Number(body.age || 75),
        gender: String(body.gender || 'Female') as Patient['gender'],
        bloodGroup: String(body.bloodGroup || ''),
        roomNumber: String(body.roomNumber || ''),
        bedNumber: String(body.bedNumber || ''),
        admissionDate: String(body.admissionDate || ''),
        emergencyContactName: String(body.emergencyContactName || ''),
        emergencyContactPhone: String(body.emergencyContactPhone || ''),
        familyContactName: String(body.familyContactName || ''),
        familyContactPhone: String(body.familyContactPhone || ''),
        doctorId: body.doctorId ? String(body.doctorId) : null,
        caretakerId: body.caretakerId ? String(body.caretakerId) : null,
        status: body.status === 'Discharged' ? 'Discharged' : 'Active',
        notes: String(body.notes || ''),
      }),
    };
  }
  const patMatch = pathname.match(/^\/api\/patients\/([^/]+)$/);
  if (patMatch && method === 'GET') {
    return fsGetPatientProfile(patMatch[1]);
  }
  if (patMatch && method === 'PUT') {
    return {
      patient: await fsUpdatePatient(patMatch[1], {
        name: String(body.name || ''),
        age: Number(body.age || 75),
        gender: String(body.gender || 'Female') as Patient['gender'],
        bloodGroup: String(body.bloodGroup || ''),
        roomNumber: String(body.roomNumber || ''),
        bedNumber: String(body.bedNumber || ''),
        admissionDate: String(body.admissionDate || ''),
        emergencyContactName: String(body.emergencyContactName || ''),
        emergencyContactPhone: String(body.emergencyContactPhone || ''),
        familyContactName: String(body.familyContactName || ''),
        familyContactPhone: String(body.familyContactPhone || ''),
        doctorId: body.doctorId ? String(body.doctorId) : null,
        caretakerId: body.caretakerId ? String(body.caretakerId) : null,
        status: body.status === 'Discharged' ? 'Discharged' : 'Active',
        notes: String(body.notes || ''),
      }),
    };
  }

  // Diseases & Allergies
  const patDisMatch = pathname.match(/^\/api\/patients\/([^/]+)\/diseases$/);
  if (patDisMatch && method === 'POST') {
    return {
      disease: await fsAddDisease(patDisMatch[1], {
        name: String(body.name || ''),
        diagnosedDate: String(body.diagnosedDate || ''),
        severity: String(body.severity || 'Moderate') as SeverityLevel,
        notes: String(body.notes || ''),
      }),
    };
  }
  const patAlgMatch = pathname.match(/^\/api\/patients\/([^/]+)\/allergies$/);
  if (patAlgMatch && method === 'POST') {
    return {
      allergy: await fsAddAllergy(patAlgMatch[1], {
        allergen: String(body.allergen || ''),
        reaction: String(body.reaction || ''),
        severity: String(body.severity || 'Moderate') as SeverityLevel,
        notes: String(body.notes || ''),
      }),
    };
  }
  const delDisMatch = pathname.match(/^\/api\/diseases\/([^/]+)$/);
  if (delDisMatch && method === 'DELETE') {
    // Look up patientId across loaded residents
    const patients = await fsListPatients();
    for (const p of patients) {
      if ((p.diseases || []).some((d) => d.id === delDisMatch[1])) {
        await fsDeleteDisease(p.id, delDisMatch[1]);
        return { ok: true };
      }
    }
    return { ok: true };
  }
  const delAlgMatch = pathname.match(/^\/api\/allergies\/([^/]+)$/);
  if (delAlgMatch && method === 'DELETE') {
    const patients = await fsListPatients();
    for (const p of patients) {
      if ((p.allergies || []).some((a) => a.id === delAlgMatch[1])) {
        await fsDeleteAllergy(p.id, delAlgMatch[1]);
        return { ok: true };
      }
    }
    return { ok: true };
  }

  // Medicines
  if (method === 'POST' && pathname === '/api/medicines/allergy-check') {
    const profile = await fsGetPatientProfile(String(body.patientId || ''));
    return { warnings: checkAllergyMatchesClient(String(body.medicineName || ''), profile.allergies) };
  }
  if (method === 'GET' && pathname === '/api/medicines') {
    return { medicines: await fsListMedicines(url.searchParams.get('patientId') || undefined) };
  }
  if (method === 'POST' && pathname === '/api/medicines') {
    return {
      medicine: await fsCreateMedicine({
        patientId: String(body.patientId || ''),
        name: String(body.name || ''),
        dosage: String(body.dosage || ''),
        timing: Array.isArray(body.timing) ? body.timing.map(String) : [],
        foodTiming: String(body.foodTiming || 'After Food') as FoodTiming,
        startDate: String(body.startDate || ''),
        endDate: body.endDate ? String(body.endDate) : null,
        expiryDate: body.expiryDate ? String(body.expiryDate) : null,
        doctorId: body.doctorId ? String(body.doctorId) : null,
        stockQuantity: Number(body.stockQuantity || 0),
        lowStockThreshold: Number(body.lowStockThreshold || 10),
        instructions: String(body.instructions || ''),
        active: body.active !== false,
        acknowledgeAllergy: Boolean(body.acknowledgeAllergy),
      }),
    };
  }
  const medMatch = pathname.match(/^\/api\/medicines\/([^/]+)$/);
  if (medMatch && method === 'PUT') {
    return {
      medicine: await fsUpdateMedicine(medMatch[1], {
        patientId: String(body.patientId || ''),
        name: String(body.name || ''),
        dosage: String(body.dosage || ''),
        timing: Array.isArray(body.timing) ? body.timing.map(String) : [],
        foodTiming: String(body.foodTiming || 'After Food') as FoodTiming,
        startDate: String(body.startDate || ''),
        endDate: body.endDate ? String(body.endDate) : null,
        expiryDate: body.expiryDate ? String(body.expiryDate) : null,
        doctorId: body.doctorId ? String(body.doctorId) : null,
        stockQuantity: Number(body.stockQuantity || 0),
        lowStockThreshold: Number(body.lowStockThreshold || 10),
        instructions: String(body.instructions || ''),
        active: body.active !== false,
        acknowledgeAllergy: Boolean(body.acknowledgeAllergy),
      }),
    };
  }
  if (medMatch && method === 'DELETE') {
    await fsDeleteMedicine(medMatch[1]);
    return { ok: true };
  }

  // Daily Schedule & Dose Recording
  if (method === 'GET' && pathname === '/api/schedule') {
    const dateIso = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);
    const items = await fsGetDailySchedule(dateIso, url.searchParams.get('patientId') || undefined);
    return { date: dateIso, items };
  }
  if (method === 'POST' && pathname === '/api/doses') {
    return {
      doseLog: await fsRecordDose({
        medicineId: String(body.medicineId || ''),
        scheduledDate: String(body.scheduledDate || ''),
        scheduledTime: String(body.scheduledTime || ''),
        status: String(body.status) as DoseStatus,
        reason: String(body.reason || ''),
        allergyOverrideNote: String(body.allergyOverrideNote || ''),
      }),
    };
  }

  // Reports & Audit
  if (method === 'GET' && pathname === '/api/reports/monthly') {
    const month = url.searchParams.get('month') || new Date().toISOString().slice(0, 7);
    return fsGetMonthlyReport(month, url.searchParams.get('patientId') || undefined);
  }
  if (method === 'GET' && pathname === '/api/audit-logs') {
    return {
      logs: await fsListAuditLogs({
        entityType: url.searchParams.get('entityType') || undefined,
        search: url.searchParams.get('search') || undefined,
      }),
    };
  }

  throw new Error(`Unsupported Firestore operation: ${method} ${pathname}`);
}
